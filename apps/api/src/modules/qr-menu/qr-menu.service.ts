/**
 * QrMenuService — QR Menü modülünün tüm iş mantığı (SCHEMA.md §4, BACKEND.md §5.5).
 *
 * Tenant izolasyonu: kimlik doğrulamalı endpointler forCurrentTenant();
 * public endpointler forTenant(id) ile (misafir bağlamı yok).
 * Audit: her mutasyon AuditService.log ile kaydedilir.
 * Realtime: RealtimeService.emitToTenant ile yalnız ilgili firmaya yayın.
 * Dosya: ürün görseli FilesService.uploadPublic (R2 public bucket).
 */
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  Optional,
  Inject,
} from "@nestjs/common";
import IORedis, { Redis } from "ioredis";
import * as QRCode from "qrcode";
import sharp from "sharp";

import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../../common/audit.service";
import { RealtimeService } from "../../core/realtime/realtime.service";
import { FilesService } from "../../core/files/files.service";
import { NotificationService } from "../../core/notifications/notification.service";
import { KotaService } from "../../core/kota/kota.service";
import { anyMatch } from "@kodbox/capability";
import {
  notFound,
  conflict,
  forbidden,
  rateLimited,
  validation,
} from "../../common/errors";
import type { CurrentUser } from "../../common/decorators/current-user.decorator";

import type { KategoriOlusturDto, KategoriGuncelleDto } from "./dto/kategori.dto";
import type { UrunOlusturDto, UrunGuncelleDto } from "./dto/urun.dto";
import type { MasaOlusturDto } from "./dto/masa.dto";
import type { AyarlarGuncelleDto, GarsonSesTercihiDto } from "./dto/ayarlar.dto";
import { QrEvents } from "./events";

/** DuyuruGate cross-module arayüzü (duyuru modülü tarafından sağlanır). */
export interface IDuyuruGate {
  aktifDuyurulariGetir(
    tenantId: string,
  ): Promise<Array<{ id: string; baslik: string; icerik: string | null }>>;
}

/** Injection token — DuyuruModule bu token ile gate'ini export eder. */
export const DUYURU_GATE_TOKEN = "DUYURU_GATE";

/** Türkçe karakter → ascii eşlemesi (masaKodu slug üretimi için). */
const TR_ASCII: Record<string, string> = {
  ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u",
  Ç: "c", Ğ: "g", İ: "i", I: "i", Ö: "o", Ş: "s", Ü: "u",
};

/**
 * `ad`'dan masaKodu tabanı üretir: Türkçe harfleri asciile, küçült,
 * [a-z0-9] dışını tireye çevir, baş/son tireleri kırp. Boşsa "masa".
 * Sonuç masaKodu regex'ine (`^[a-z0-9-]+$`) uyar.
 */
function masaKoduTabani(ad: string): string {
  const ascii = ad.replace(/[çğıöşüÇĞİIÖŞÜ]/g, (c) => TR_ASCII[c] ?? c);
  const slug = ascii
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40); // benzersizlik soneki için pay bırak (kolon 50)
  return slug || "masa";
}

@Injectable()
export class QrMenuService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QrMenuService.name);
  private redis!: Redis;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly files: FilesService,
    /** NotificationsModule @Global (BACKEND.md §5.5) — ekstra import gerekmez. */
    private readonly notifications: NotificationService,
    /** KotaModule @Global (MODULE-STANDARD §1.17) — ekstra import gerekmez. */
    private readonly kota: KotaService,
    /** DuyuruGate — duyuru modülü tarafından sağlanır; opsiyonel (paralel build). */
    @Optional()
    @Inject(DUYURU_GATE_TOKEN)
    private readonly duyuruGate: IDuyuruGate | undefined,
  ) {}

  onModuleInit(): void {
    const url = process.env.REDIS_URL ?? "redis://localhost:6399";
    this.redis = new IORedis(url, { maxRetriesPerRequest: null });
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis?.quit();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // KATEGORİLER
  // ─────────────────────────────────────────────────────────────────────────

  async listKategoriler(user: CurrentUser) {
    const db = this.prisma.forCurrentTenant();
    const kategoriler = await db.qrKategori.findMany({
      where: { deletedAt: null },
      orderBy: { sira: "asc" },
      include: { _count: { select: { urunler: { where: { deletedAt: null } } } } },
    });
    return kategoriler.map((k) => ({
      ...k,
      urunSayisi: k._count.urunler,
      _count: undefined,
    }));
  }

  async getirKategori(id: string, user: CurrentUser) {
    const db = this.prisma.forCurrentTenant();
    const kategori = await db.qrKategori.findFirst({
      where: { id, deletedAt: null },
    });
    if (!kategori) throw notFound("Kategori bulunamadı");
    return kategori;
  }

  async olusturKategori(
    dto: KategoriOlusturDto,
    user: CurrentUser,
    ip: string,
  ) {
    const db = this.prisma.forCurrentTenant();
    const kategori = await db.qrKategori.create({
      data: {
        tenantId: user.tenantId!,
        ad: dto.ad,
        sira: dto.sira,
        gorunur: dto.gorunur,
        createdBy: user.userId,
        updatedBy: user.userId,
      },
    });
    await this.audit.log({
      action: "qr.kategori.olustur",
      resourceType: "qr_kategori",
      resourceId: kategori.id,
      newValue: kategori,
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    return kategori;
  }

  async guncelleKategori(
    id: string,
    dto: KategoriGuncelleDto,
    user: CurrentUser,
    ip: string,
  ) {
    const db = this.prisma.forCurrentTenant();
    const eskiKategori = await db.qrKategori.findFirst({
      where: { id, deletedAt: null },
    });
    if (!eskiKategori) throw notFound("Kategori bulunamadı");

    const kategori = await db.qrKategori.update({
      where: { id },
      data: {
        ...dto,
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });
    await this.audit.log({
      action: "qr.kategori.guncelle",
      resourceType: "qr_kategori",
      resourceId: id,
      oldValue: eskiKategori,
      newValue: kategori,
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    return kategori;
  }

  async silKategori(id: string, user: CurrentUser, ip: string) {
    const db = this.prisma.forCurrentTenant();
    const kategori = await db.qrKategori.findFirst({
      where: { id, deletedAt: null },
    });
    if (!kategori) throw notFound("Kategori bulunamadı");

    const silindi = await db.qrKategori.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: user.userId, updatedAt: new Date() },
    });
    await this.audit.log({
      action: "qr.kategori.sil",
      resourceType: "qr_kategori",
      resourceId: id,
      oldValue: kategori,
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    return silindi;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // ÜRÜNLER
  // ─────────────────────────────────────────────────────────────────────────

  async listUrunler(
    user: CurrentUser,
    query: { kategoriId?: string; durum?: string; q?: string },
  ) {
    const db = this.prisma.forCurrentTenant();
    const urunler = await db.qrUrun.findMany({
      where: {
        deletedAt: null,
        ...(query.kategoriId ? { kategoriId: query.kategoriId } : {}),
        ...(query.durum
          ? { durum: query.durum as "gorunur" | "tukendi" | "gizli" }
          : {}),
        ...(query.q
          ? { ad: { contains: query.q, mode: "insensitive" } }
          : {}),
      },
      orderBy: [{ kategoriId: "asc" }, { sira: "asc" }],
      include: { kategori: { select: { ad: true } } },
    });
    return urunler.map((u) => ({ ...u, fiyat: parseFloat(u.fiyat.toString()) }));
  }

  async getirUrun(id: string, user: CurrentUser) {
    const db = this.prisma.forCurrentTenant();
    const urun = await db.qrUrun.findFirst({ where: { id, deletedAt: null } });
    if (!urun) throw notFound("Ürün bulunamadı");
    return { ...urun, fiyat: parseFloat(urun.fiyat.toString()) };
  }

  async olusturUrun(dto: UrunOlusturDto, user: CurrentUser, ip: string) {
    const db = this.prisma.forCurrentTenant();
    // Kategori varlık kontrolü (RLS korumalı)
    const kategori = await db.qrKategori.findFirst({
      where: { id: dto.kategoriId, deletedAt: null },
    });
    if (!kategori) throw notFound("Kategori bulunamadı");

    // Ürün limiti — kota (MODULE-STANDARD §1.17): efektif = min(firma, platform tavanı).
    // Aşımda forbidden fırlatır + Sistem Uyarıları'na bildirir (KotaService.kotaKontrolVeUyar).
    await this.kota.kotaKontrolVeUyar(user.tenantId!, "qr", "urunLimiti", () =>
      db.qrUrun.count({ where: { deletedAt: null } }),
    );
    // Aylık ürün ekleme kotası — audit_log sayacı (kaynak="sayac" referans örneği).
    await this.kota.kotaKontrolVeUyar(user.tenantId!, "qr", "aylikUrunEkleme");

    const urun = await db.qrUrun.create({
      data: {
        tenantId: user.tenantId!,
        ad: dto.ad,
        aciklama: dto.aciklama ?? null,
        fiyat: dto.fiyat,
        kategoriId: dto.kategoriId,
        durum: dto.durum,
        sira: dto.sira,
        gorselUrl: dto.gorselUrl ?? null,
        createdBy: user.userId,
        updatedBy: user.userId,
      },
    });
    await this.audit.log({
      action: "qr.urun.olustur",
      resourceType: "qr_urun",
      resourceId: urun.id,
      newValue: { ...urun, fiyat: parseFloat(urun.fiyat.toString()) },
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    this.realtime.emitToTenant(user.tenantId!, QrEvents.URUN_DEGISTI, {
      tip: "olustur",
      urunId: urun.id,
    });
    return { ...urun, fiyat: parseFloat(urun.fiyat.toString()) };
  }

  async guncelleUrun(
    id: string,
    dto: UrunGuncelleDto,
    user: CurrentUser,
    ip: string,
  ) {
    const db = this.prisma.forCurrentTenant();
    const eskiUrun = await db.qrUrun.findFirst({ where: { id, deletedAt: null } });
    if (!eskiUrun) throw notFound("Ürün bulunamadı");

    if (dto.kategoriId) {
      const kategori = await db.qrKategori.findFirst({
        where: { id: dto.kategoriId, deletedAt: null },
      });
      if (!kategori) throw notFound("Kategori bulunamadı");
    }

    const urun = await db.qrUrun.update({
      where: { id },
      data: {
        ...(dto.ad !== undefined ? { ad: dto.ad } : {}),
        ...(dto.aciklama !== undefined ? { aciklama: dto.aciklama } : {}),
        ...(dto.fiyat !== undefined ? { fiyat: dto.fiyat } : {}),
        ...(dto.kategoriId !== undefined ? { kategoriId: dto.kategoriId } : {}),
        ...(dto.durum !== undefined ? { durum: dto.durum } : {}),
        ...(dto.sira !== undefined ? { sira: dto.sira } : {}),
        ...(dto.gorselUrl !== undefined ? { gorselUrl: dto.gorselUrl } : {}),
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });
    await this.audit.log({
      action: "qr.urun.duzenle",
      resourceType: "qr_urun",
      resourceId: id,
      oldValue: { ...eskiUrun, fiyat: parseFloat(eskiUrun.fiyat.toString()) },
      newValue: { ...urun, fiyat: parseFloat(urun.fiyat.toString()) },
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    this.realtime.emitToTenant(user.tenantId!, QrEvents.URUN_DEGISTI, {
      tip: "guncelle",
      urunId: id,
    });
    return { ...urun, fiyat: parseFloat(urun.fiyat.toString()) };
  }

  async gorselYukle(
    id: string,
    file: { buffer: Buffer; originalname: string; mimetype: string },
    user: CurrentUser,
    ip: string,
  ) {
    const db = this.prisma.forCurrentTenant();
    const urun = await db.qrUrun.findFirst({ where: { id, deletedAt: null } });
    if (!urun) throw notFound("Ürün bulunamadı");

    // Görsel her zaman 800x800 WebP'ye normalize edilir — misafir/admin
    // gösteriminde tek bir 1:1 oran garantisi + bozuk dosyaya karşı güvenli
    // yeniden encode (client zaten kırpıp gönderse de bu katman korunur).
    const key = `urunler/${urun.id}.webp`;
    let webpBuffer: Buffer;
    try {
      webpBuffer = await sharp(file.buffer)
        .resize(800, 800, { fit: "cover", position: "center" })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      throw validation({ gorsel: "Geçersiz veya bozuk görsel dosyası" });
    }
    const gorselUrlHam = await this.files.uploadPublic(
      user.tenantId!,
      key,
      webpBuffer,
      "image/webp",
    );
    // Cache-busting — aynı ürün için tekrar yükleme aynı key'i overwrite
    // eder; versiyon query-string'i olmadan tarayıcı/CDN eski görseli
    // gösterebilir.
    const gorselUrl = `${gorselUrlHam}?v=${Date.now()}`;

    const guncellendi = await db.qrUrun.update({
      where: { id },
      data: { gorselUrl, updatedBy: user.userId, updatedAt: new Date() },
    });
    await this.audit.log({
      action: "qr.urun.gorsel_yukle",
      resourceType: "qr_urun",
      resourceId: id,
      oldValue: { gorselUrl: urun.gorselUrl },
      newValue: { gorselUrl },
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    this.realtime.emitToTenant(user.tenantId!, QrEvents.URUN_DEGISTI, {
      tip: "gorsel_guncelle",
      urunId: id,
    });
    return { ...guncellendi, fiyat: parseFloat(guncellendi.fiyat.toString()) };
  }

  async silUrun(id: string, user: CurrentUser, ip: string) {
    const db = this.prisma.forCurrentTenant();
    const urun = await db.qrUrun.findFirst({ where: { id, deletedAt: null } });
    if (!urun) throw notFound("Ürün bulunamadı");

    const silindi = await db.qrUrun.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: user.userId, updatedAt: new Date() },
    });
    await this.audit.log({
      action: "qr.urun.sil",
      resourceType: "qr_urun",
      resourceId: id,
      oldValue: { ...urun, fiyat: parseFloat(urun.fiyat.toString()) },
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    this.realtime.emitToTenant(user.tenantId!, QrEvents.URUN_DEGISTI, {
      tip: "sil",
      urunId: id,
    });
    return silindi;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MASALAR
  // ─────────────────────────────────────────────────────────────────────────

  private misafirUrl(slug: string, masaKodu: string): string {
    const appDomain = process.env.APP_DOMAIN ?? "kodbox.com.tr";
    // Path-based misafir yüzeyi: tek proxy'li subdomain + firma slug'ı path'te.
    return `https://qr.${appDomain}/${slug}/menu/${masaKodu}`;
  }

  private async getTenantSlug(tenantId: string): Promise<string> {
    const tenant = await this.prisma.admin.tenant.findUnique({
      where: { id: tenantId },
      select: { slug: true },
    });
    return tenant?.slug ?? "";
  }

  async listMasalar(user: CurrentUser) {
    const db = this.prisma.forCurrentTenant();
    const [masalar, slug] = await Promise.all([
      db.qrMasa.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "asc" },
      }),
      this.getTenantSlug(user.tenantId!),
    ]);
    return masalar.map((m) => ({
      ...m,
      misafirUrl: this.misafirUrl(slug, m.masaKodu),
    }));
  }

  async getirMasa(id: string, user: CurrentUser) {
    const db = this.prisma.forCurrentTenant();
    const masa = await db.qrMasa.findFirst({ where: { id, deletedAt: null } });
    if (!masa) throw notFound("Masa bulunamadı");
    const slug = await this.getTenantSlug(user.tenantId!);
    return { ...masa, misafirUrl: this.misafirUrl(slug, masa.masaKodu) };
  }

  /**
   * `taban` slug'ından tenant içinde benzersiz masaKodu döndürür.
   * Çakışma varsa -2, -3 … soneki dener. Yalnız silinmemiş masalarla karşılaştırır.
   */
  private async benzersizMasaKodu(taban: string): Promise<string> {
    const db = this.prisma.forCurrentTenant();
    let aday = taban;
    let n = 2;
    while (
      await db.qrMasa.findFirst({
        where: { masaKodu: aday, deletedAt: null },
      })
    ) {
      aday = `${taban}-${n}`;
      n += 1;
    }
    return aday;
  }

  async olusturMasa(dto: MasaOlusturDto, user: CurrentUser, ip: string) {
    const db = this.prisma.forCurrentTenant();

    // masaKodu: verilmişse aynen kullan (benzersiz olmalı); verilmemişse `ad`'dan
    // tenant içinde benzersiz üret. Kod QR kimliği olduğundan sonradan değişmez.
    let masaKodu: string;
    if (dto.masaKodu) {
      const mevcutMasa = await db.qrMasa.findFirst({
        where: { masaKodu: dto.masaKodu, deletedAt: null },
      });
      if (mevcutMasa) throw conflict("Bu masa kodu zaten kullanımda");
      masaKodu = dto.masaKodu;
    } else {
      masaKodu = await this.benzersizMasaKodu(masaKoduTabani(dto.ad));
    }

    const masa = await db.qrMasa.create({
      data: {
        tenantId: user.tenantId!,
        ad: dto.ad,
        masaKodu,
        createdBy: user.userId,
        updatedBy: user.userId,
      },
    });
    await this.audit.log({
      action: "qr.masa.olustur",
      resourceType: "qr_masa",
      resourceId: masa.id,
      newValue: masa,
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    const slug = await this.getTenantSlug(user.tenantId!);
    return { ...masa, misafirUrl: this.misafirUrl(slug, masa.masaKodu) };
  }

  async silMasa(id: string, user: CurrentUser, ip: string) {
    const db = this.prisma.forCurrentTenant();
    const masa = await db.qrMasa.findFirst({ where: { id, deletedAt: null } });
    if (!masa) throw notFound("Masa bulunamadı");

    const silindi = await db.qrMasa.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: user.userId, updatedAt: new Date() },
    });
    await this.audit.log({
      action: "qr.masa.sil",
      resourceType: "qr_masa",
      resourceId: id,
      oldValue: masa,
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    return silindi;
  }

  async qrKodPng(masaId: string, user: CurrentUser): Promise<Buffer> {
    const db = this.prisma.forCurrentTenant();
    const masa = await db.qrMasa.findFirst({
      where: { id: masaId, deletedAt: null },
    });
    if (!masa) throw notFound("Masa bulunamadı");
    const slug = await this.getTenantSlug(user.tenantId!);
    const url = this.misafirUrl(slug, masa.masaKodu);
    return QRCode.toBuffer(url, { type: "png", width: 300 });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // GARSON ÇAĞRI
  // ─────────────────────────────────────────────────────────────────────────

  async listGarsonCagri(user: CurrentUser, sadeceBekleyen = false) {
    const db = this.prisma.forCurrentTenant();
    return db.qrGarsonCagri.findMany({
      where: {
        ...(sadeceBekleyen ? { durum: "yeni" } : {}),
      },
      include: { masa: { select: { ad: true, masaKodu: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async ilgilenildi(id: string, user: CurrentUser, ip: string) {
    const db = this.prisma.forCurrentTenant();
    const cagri = await db.qrGarsonCagri.findFirst({ where: { id } });
    if (!cagri) throw notFound("Garson çağrısı bulunamadı");
    if (cagri.durum === "ilgilenildi")
      throw conflict("Bu çağrı zaten yanıtlanmış");

    const guncellendi = await db.qrGarsonCagri.update({
      where: { id },
      data: { durum: "ilgilenildi", handledBy: user.userId, handledAt: new Date() },
      include: { masa: { select: { ad: true, masaKodu: true } } },
    });
    await this.audit.log({
      action: "qr.garson_cagri.yonet",
      resourceType: "qr_garson_cagri",
      resourceId: id,
      oldValue: { durum: cagri.durum },
      newValue: { durum: "ilgilenildi", handledBy: user.userId },
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    this.realtime.emitToTenant(
      user.tenantId!,
      QrEvents.GARSON_CAGRI_GUNCELLENDI,
      {
        cagriId: id,
        durum: "ilgilenildi",
        masaAd: guncellendi.masa.ad,
        handledBy: user.userId,
      },
    );
    return guncellendi;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // AYARLAR — tenant başına tek satır (qr_menu_ayarlari)
  // ─────────────────────────────────────────────────────────────────────────

  async getirAyarlar(user: CurrentUser) {
    const db = this.prisma.forCurrentTenant();
    const ayarlar = await db.qrMenuAyarlari.findUnique({
      where: { tenantId: user.tenantId! },
    });
    return {
      acilisAnimasyonuAktif: ayarlar?.acilisAnimasyonuAktif ?? false,
      acilisAnimasyonuTuru: ayarlar?.acilisAnimasyonuTuru ?? "coffee-love",
      garsonSesliAnonsIzin: ayarlar?.garsonSesliAnonsIzin ?? false,
      garsonBildirimSesiIzin: ayarlar?.garsonBildirimSesiIzin ?? true,
      garsonBildirimSesiTuru: ayarlar?.garsonBildirimSesiTuru ?? "bildirim",
    };
  }

  async guncelleAyarlar(dto: AyarlarGuncelleDto, user: CurrentUser, ip: string) {
    const db = this.prisma.forCurrentTenant();
    const onceki = await db.qrMenuAyarlari.findUnique({
      where: { tenantId: user.tenantId! },
    });
    const guncellendi = await db.qrMenuAyarlari.upsert({
      where: { tenantId: user.tenantId! },
      create: {
        tenantId: user.tenantId!,
        acilisAnimasyonuAktif: dto.acilisAnimasyonuAktif,
        acilisAnimasyonuTuru: dto.acilisAnimasyonuTuru,
        garsonSesliAnonsIzin: dto.garsonSesliAnonsIzin,
        garsonBildirimSesiIzin: dto.garsonBildirimSesiIzin,
        garsonBildirimSesiTuru: dto.garsonBildirimSesiTuru,
        updatedBy: user.userId,
      },
      update: {
        acilisAnimasyonuAktif: dto.acilisAnimasyonuAktif,
        acilisAnimasyonuTuru: dto.acilisAnimasyonuTuru,
        garsonSesliAnonsIzin: dto.garsonSesliAnonsIzin,
        garsonBildirimSesiIzin: dto.garsonBildirimSesiIzin,
        garsonBildirimSesiTuru: dto.garsonBildirimSesiTuru,
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });
    await this.audit.log({
      action: "qr.ayarlar.guncelle",
      resourceType: "qr_menu_ayarlari",
      resourceId: guncellendi.id,
      oldValue: onceki
        ? {
            acilisAnimasyonuAktif: onceki.acilisAnimasyonuAktif,
            acilisAnimasyonuTuru: onceki.acilisAnimasyonuTuru,
            garsonSesliAnonsIzin: onceki.garsonSesliAnonsIzin,
            garsonBildirimSesiIzin: onceki.garsonBildirimSesiIzin,
            garsonBildirimSesiTuru: onceki.garsonBildirimSesiTuru,
          }
        : null,
      newValue: {
        acilisAnimasyonuAktif: guncellendi.acilisAnimasyonuAktif,
        acilisAnimasyonuTuru: guncellendi.acilisAnimasyonuTuru,
        garsonSesliAnonsIzin: guncellendi.garsonSesliAnonsIzin,
        garsonBildirimSesiIzin: guncellendi.garsonBildirimSesiIzin,
        garsonBildirimSesiTuru: guncellendi.garsonBildirimSesiTuru,
      },
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });
    return {
      acilisAnimasyonuAktif: guncellendi.acilisAnimasyonuAktif,
      acilisAnimasyonuTuru: guncellendi.acilisAnimasyonuTuru,
      garsonSesliAnonsIzin: guncellendi.garsonSesliAnonsIzin,
      garsonBildirimSesiIzin: guncellendi.garsonBildirimSesiIzin,
      garsonBildirimSesiTuru: guncellendi.garsonBildirimSesiTuru,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // GARSON ÇAĞRI SESİ — iki katman (1: firma ana anahtarı, 2: hesap bazlı tercih)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Model B etkin değer hesabı: firma izni kapalıysa 2. katman hiç devreye
   * girmez (kilitli); açıksa kullanıcı tercihi (null ise varsayılan) geçerlidir.
   * Ses türünde kilit yok — yalnız miras (kullanıcı ?? firma varsayılanı).
   */
  async getirGarsonSesAyarlari(user: CurrentUser) {
    const db = this.prisma.forCurrentTenant();
    const [firmaAyar, kullaniciTercih] = await Promise.all([
      db.qrMenuAyarlari.findUnique({ where: { tenantId: user.tenantId! } }),
      db.qrGarsonSesTercihi.findUnique({
        where: { tenantId_userId: { tenantId: user.tenantId!, userId: user.userId } },
      }),
    ]);

    const firma = {
      sesliAnonsIzin: firmaAyar?.garsonSesliAnonsIzin ?? false,
      bildirimSesiIzin: firmaAyar?.garsonBildirimSesiIzin ?? true,
      bildirimSesiTuru: firmaAyar?.garsonBildirimSesiTuru ?? "bildirim",
    };
    const kullanici = {
      sesliAnons: kullaniciTercih?.sesliAnons ?? null,
      bildirimSesi: kullaniciTercih?.bildirimSesi ?? null,
      bildirimSesiTuru: kullaniciTercih?.bildirimSesiTuru ?? null,
    };
    const etkin = {
      anons: firma.sesliAnonsIzin ? (kullanici.sesliAnons ?? false) : false,
      can: firma.bildirimSesiIzin ? (kullanici.bildirimSesi ?? true) : false,
      sesTuru: kullanici.bildirimSesiTuru ?? firma.bildirimSesiTuru,
    };

    return { firma, kullanici, etkin };
  }

  async guncelleGarsonSesTercihi(
    dto: GarsonSesTercihiDto,
    user: CurrentUser,
    ip: string,
  ) {
    const db = this.prisma.forCurrentTenant();
    const onceki = await db.qrGarsonSesTercihi.findUnique({
      where: { tenantId_userId: { tenantId: user.tenantId!, userId: user.userId } },
    });
    const guncellendi = await db.qrGarsonSesTercihi.upsert({
      where: { tenantId_userId: { tenantId: user.tenantId!, userId: user.userId } },
      create: {
        tenantId: user.tenantId!,
        userId: user.userId,
        sesliAnons: dto.sesliAnons ?? null,
        bildirimSesi: dto.bildirimSesi ?? null,
        bildirimSesiTuru: dto.bildirimSesiTuru ?? null,
      },
      update: {
        ...(dto.sesliAnons !== undefined ? { sesliAnons: dto.sesliAnons } : {}),
        ...(dto.bildirimSesi !== undefined ? { bildirimSesi: dto.bildirimSesi } : {}),
        ...(dto.bildirimSesiTuru !== undefined
          ? { bildirimSesiTuru: dto.bildirimSesiTuru }
          : {}),
        updatedAt: new Date(),
      },
    });
    await this.audit.log({
      action: "qr.garson_ses_tercihi.guncelle",
      resourceType: "qr_garson_ses_tercihi",
      resourceId: guncellendi.id,
      oldValue: onceki
        ? {
            sesliAnons: onceki.sesliAnons,
            bildirimSesi: onceki.bildirimSesi,
            bildirimSesiTuru: onceki.bildirimSesiTuru,
          }
        : null,
      newValue: {
        sesliAnons: guncellendi.sesliAnons,
        bildirimSesi: guncellendi.bildirimSesi,
        bildirimSesiTuru: guncellendi.bildirimSesiTuru,
      },
      actorUserId: user.userId,
      tenantId: user.tenantId,
      ip,
    });

    return this.getirGarsonSesAyarlari(user);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PUBLIC ENDPOINTLERİ (auth yok — misafir yüzey)
  // ─────────────────────────────────────────────────────────────────────────

  /** Host header'dan slug çıkar; APP_DOMAIN env'den. */
  private slugFromHost(host: string): string | null {
    const appDomain = process.env.APP_DOMAIN ?? "kodbox.com.tr";
    const hostWithoutPort = host.split(":")[0];
    const suffix = `.${appDomain}`;
    if (!hostWithoutPort.endsWith(suffix)) return null;
    return hostWithoutPort.slice(0, -suffix.length) || null;
  }

  /**
   * Misafir tenant slug çözümü — `x-kodbox-tenant-slug` header'ı (veya
   * `?slug=`) verilmişse ÖNCELİKLİDİR; yoksa Host header'ından çözülür.
   * Web tarafı, misafir menü fetch'lerini sabit bir API domain'ine yaptığı
   * için Host header her zaman gerçek tenant subdomain'ini yansıtmaz —
   * bu yüzden açık slug override desteklenir.
   */
  private resolveGuestSlug(host: string, slugOverride?: string): string | null {
    const trimmed = slugOverride?.trim();
    if (trimmed) return trimmed;
    return this.slugFromHost(host);
  }

  /**
   * Yayınlanmış menüyü döndürür (misafir — auth yok).
   * Host'tan (veya `x-kodbox-tenant-slug` header/`?slug=` override'ından)
   * tenant çözülür; forTenant ile RLS korumalı okuma.
   * DuyuruGate ile aktif duyurular eklenir (cross-module kapı).
   */
  async publicMenuGetir(masaKodu: string, host: string, slugOverride?: string) {
    const slug = this.resolveGuestSlug(host, slugOverride);
    if (!slug) throw notFound("Geçersiz domain");

    // Tenant çözümü — prisma.admin (slug global unique, bypass gerekli)
    const tenant = await this.prisma.admin.tenant.findUnique({
      where: { slug },
      select: { id: true, ad: true, logoUrl: true, durum: true },
    });
    if (!tenant || tenant.durum !== "aktif") throw notFound("Firma bulunamadı");

    const db = this.prisma.forTenant(tenant.id);

    // Masa bul
    const masa = await db.qrMasa.findFirst({
      where: { masaKodu, deletedAt: null },
      select: { id: true, ad: true, masaKodu: true },
    });
    if (!masa) throw notFound("Masa bulunamadı");

    // Yayınlanmış kategoriler + ürünler (fail-closed RLS + public filtre).
    // Misafire 'gorunur' VE 'tukendi' ürünler gelir (tükendi silik + üstü çizili
    // fiyat + rozet ile gösterilir); yalnız 'gizli' ve silinmiş ürünler saklanır.
    const kategoriler = await db.qrKategori.findMany({
      where: { gorunur: true, deletedAt: null },
      orderBy: { sira: "asc" },
      include: {
        urunler: {
          where: { durum: { in: ["gorunur", "tukendi"] }, deletedAt: null },
          orderBy: { sira: "asc" },
          select: {
            id: true,
            ad: true,
            aciklama: true,
            fiyat: true,
            gorselUrl: true,
            durum: true,
            sira: true,
          },
        },
      },
    });

    // Entitlement kontrolü — garson çağırma aktif mi?
    const entitlements = await db.entitlement.findMany({
      select: { capabilityKey: true },
    });
    const garsonCagriAktif = anyMatch(
      entitlements.map((e) => e.capabilityKey),
      "qr.garson_cagri.olustur",
    );

    // Duyurular — cross-module kapı (DuyuruGate)
    let duyurular: Array<{ id: string; baslik: string; icerik: string | null }> = [];
    if (this.duyuruGate) {
      try {
        duyurular = await this.duyuruGate.aktifDuyurulariGetir(tenant.id);
      } catch (err) {
        this.logger.warn("DuyuruGate.aktifDuyurulariGetir hatası:", err);
      }
    }

    // QR Menü ayarları — misafir açılış animasyonu (satır yoksa varsayılan kapalı)
    const ayarlar = await db.qrMenuAyarlari.findUnique({
      where: { tenantId: tenant.id },
    });

    // NOT: Şekil misafir frontend sözleşmesiyle (PublicMenuDto) BİREBİR eşleşmeli
    // — alan adları (firmaAd, masaAd, kategoriler, garsonCagriEntitlement, ...).
    return {
      firmaAd: tenant.ad,
      firmaLogoUrl: tenant.logoUrl,
      masaAd: masa.ad,
      masaKodu: masa.masaKodu,
      kategoriler: kategoriler.map((k) => ({
        id: k.id,
        ad: k.ad,
        sira: k.sira,
        urunler: k.urunler.map((u) => ({
          ...u,
          kategoriId: k.id,
          fiyat: parseFloat(u.fiyat.toString()),
        })),
      })),
      aktifDuyurular: duyurular,
      garsonCagriEntitlement: garsonCagriAktif,
      acilisAnimasyonuAktif: ayarlar?.acilisAnimasyonuAktif ?? false,
      acilisAnimasyonuTuru: ayarlar?.acilisAnimasyonuTuru ?? "coffee-love",
    };
  }

  /**
   * Misafir garson çağırır (auth yok).
   * Host'tan (veya `x-kodbox-tenant-slug` header/`?slug=` override'ından)
   * tenant çözülür. Entitlement kontrolü + Redis cooldown (masa başına ~60sn)
   * + realtime.
   */
  async publicGarsonCagir(masaKodu: string, host: string, slugOverride?: string) {
    const slug = this.resolveGuestSlug(host, slugOverride);
    if (!slug) throw notFound("Geçersiz domain");

    const tenant = await this.prisma.admin.tenant.findUnique({
      where: { slug },
      select: { id: true, durum: true },
    });
    if (!tenant || tenant.durum !== "aktif") throw notFound("Firma bulunamadı");

    const db = this.prisma.forTenant(tenant.id);

    // Entitlement kontrolü — qr.garson_cagri.* açık mı?
    const entitlements = await db.entitlement.findMany({
      select: { capabilityKey: true },
    });
    const cagriAktif = anyMatch(
      entitlements.map((e) => e.capabilityKey),
      "qr.garson_cagri.olustur",
    );
    if (!cagriAktif) {
      throw forbidden("Garson çağırma bu firmada aktif değil");
    }

    // Masa bul
    const masa = await db.qrMasa.findFirst({
      where: { masaKodu, deletedAt: null },
      select: { id: true, ad: true },
    });
    if (!masa) throw notFound("Masa bulunamadı");

    // Redis cooldown — masa başına 60 saniye (spam engeli)
    const cooldownKey = `cooldown:garson:${tenant.id}:${masa.id}`;
    const kalanSure = await this.redis.ttl(cooldownKey);
    if (kalanSure > 0) {
      throw rateLimited(
        `Bu masa için çok sık çağrı yapıldı. ${kalanSure} saniye bekleyiniz.`,
      );
    }

    // Garson çağrısı kaydet
    const cagri = await db.qrGarsonCagri.create({
      data: {
        tenantId: tenant.id,
        masaId: masa.id,
        durum: "yeni",
      },
    });

    // Cooldown set (60 saniye)
    await this.redis.set(cooldownKey, "1", "EX", 60);

    // Realtime — yalnız ilgili firma odasına (deprecate-then-delete; garson-cagri
    // sayfasının optimistik liste güncellemesi bir süre daha buna bağlı — FRONTEND.md §6.D.5)
    this.realtime.emitToTenant(tenant.id, QrEvents.GARSON_CAGRI_YENI, {
      cagriId: cagri.id,
      masaId: masa.id,
      masaAd: masa.ad,
      masaKodu,
      olusturulduAt: cagri.createdAt,
    });

    // Bildirim Çekirdek Servisi — garson çağrısı yönetme yetkisi olan kullanıcılara
    // in-app bildirim (FRONTEND.md §4.11/§6.D.5, BACKEND.md §5.5). Realtime kanalı
    // hatası notify() içinde zaten yutulur; burada yalnız notify()'in kendisi
    // (ör. beklenmeyen DB hatası) çağrının misafire dönen başarılı yanıtını
    // BLOKLAMASIN diye try/catch ile izole edilir.
    try {
      await this.notifications.notify({
        tenantId: tenant.id,
        tur: "qr.garson_cagri.yeni",
        baslik: `Garson çağrısı — ${masa.ad}`,
        onem: "uyari",
        hedef: { capability: "qr.garson_cagri.yonet" },
        kaynakModul: "qr",
        veri: { cagriId: cagri.id, masaAd: masa.ad, masaKodu },
      });
    } catch (err) {
      this.logger.error(`Garson çağrısı bildirimi gönderilemedi: ${String(err)}`);
    }

    return { basarili: true, cagriId: cagri.id };
  }
}
