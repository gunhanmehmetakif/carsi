/**
 * RandevuService — R1 "Ayarlar & Hub" + R2 "Panel randevu + PII kripto" iş mantığı
 * (dosyalar/prd-randevu.md).
 *
 * R1 kapsamı: randevu_ayar, çalışma saatleri (çoklu aralık), tatiller, sebepler
 * (+çeviri), çalışanlar, etiketler, diller — CRUD; Hub+Takvim OKUMA uçları
 * (/randevu/ozet, /randevu/takvim, /randevu/gun — müsaitlik hesabı).
 *
 * R2 kapsamı: randevu oluştur/düzenle/iptal/onayla/reddet/tamamla/gelmedi, liste/
 * detay/talepler; 6 alan PII şifreleme (CryptoService); telefon E.164 normalize +
 * HMAC; EXCLUDE (409 SLOT_DOLU) → cakismayaIzin akışı; slot geçerlilik (a-d, R1'in
 * gun() mantığıyla aynı desen). Ayrıca — R2/R3 sıralama kararı (checkpoint'te
 * raporlandı): randevu oluşturma KVKK onayına bağımlı olduğundan, KVKK metninin
 * TEMEL "yayında getir / yeni sürüm yayınla" mekaniği (kvkkGetir/kvkkYayinla)
 * burada kuruldu; sürüm geçmişi detay ucu, platform varsayılan süper-admin ekranı,
 * çoklu dil sürüm yönetimi UI'ı ve eksik-çeviri uyarısı R3 kapsamında kalır.
 *
 * Tenant izolasyonu: prisma.forCurrentTenant() (RLS fail-closed) — MODULE-STANDARD §1.3.
 * Audit: her create/update/delete AuditService.log() ile — PII değeri loglanmaz.
 * Zaman dilimi: tüm gün/saat hesapları Europe/Istanbul (sabit UTC+3) — lib/istanbul-time.ts.
 */
import { Injectable, Optional } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { anyMatch } from "@kodbox/capability";
import { PrismaService } from "../../core/prisma/prisma.service";
import { RandevuPublicRedisService } from "./public/randevu-public-redis.service";
import { CryptoService } from "../../core/crypto/crypto.service";
import { AuditService } from "../../common/audit.service";
import { RealtimeService } from "../../core/realtime/realtime.service";
import { runWithTenant } from "../../core/prisma/tenant-context";
import { AppError, notFound, conflict, validation } from "../../common/errors";
import type { CurrentUser } from "../../common/decorators/current-user.decorator";
import type {
  PatchRandevuAyarDto,
  PutCalismaSaatleriDto,
  CreateTatilDto,
} from "./dto/randevu-ayarlar.dto";
import type { CreateSebepDto, UpdateSebepDto, UpsertSebepCeviriDto } from "./dto/randevu-sebep.dto";
import type { CreateCalisanDto, UpdateCalisanDto } from "./dto/randevu-calisan.dto";
import type { CreateEtiketDto, UpdateEtiketDto } from "./dto/randevu-etiket.dto";
import type { CreateDilDto } from "./dto/randevu-dil.dto";
import type { CreateYetkiliTelefonDto, UpdateYetkiliTelefonDto } from "./dto/randevu-yetkili-telefon.dto";
import type {
  CreateRandevuDto,
  UpdateRandevuDto,
  ReddetRandevuDto,
  TamamlaRandevuDto,
  GelmediRandevuDto,
  ListeRandevuQuery,
  TalepRandevuQuery,
} from "./dto/randevu.dto";
import type { CreateKvkkMetinDto } from "./dto/randevu-kvkk.dto";
import type { RaporOzetQuery, RaporDetayQuery } from "./dto/randevu-rapor.dto";
import type { CreatePublicRandevuDto } from "./dto/randevu-public.dto";
import type {
  CreateN8nRandevuDto,
  N8nIptalDto,
  N8nAraQuery,
  N8nRaporQuery,
  N8nGunBloklaDto,
} from "./dto/randevu-n8n.dto";
import { telefonNormalizeEt, telefonGoruntuleFormati, telefonMaskele } from "./lib/telefon";
import {
  aralikCakisiyorMu,
  dakikaSaat,
  dateToSaatString,
  dateToTarihString,
  haftaGunu,
  istanbulAni,
  istanbulSimdi,
  saatDakika,
  saatStringToDate,
  tarihStringToDate,
} from "./lib/istanbul-time";

type TenantClient = ReturnType<PrismaService["forCurrentTenant"]>;
/** Ham randevu satırı (findMany dönüşü) — n8n arama/iptal/blokla deşifre yardımcılarında. */
type RandevuSatir = Awaited<ReturnType<TenantClient["randevu"]["findMany"]>>[number];

/** `randevu_ayar` satırı yoksa uygulanacak varsayılanlar (Prisma model default'larıyla birebir). */
const AYAR_VARSAYILAN = {
  randevuSuresiDk: 30,
  cokluCalisanAcik: false,
  onayModu: "otomatik" as const,
  varsayilanDil: "tr",
  spamPenceresiGun: 7,
  randevuOncedenAlmaDk: 0,
};

@Injectable()
export class RandevuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    /**
     * Ops. — public API key çözümleme önbelleği (`prd-kvkk.md` K11). Yalnız anahtar
     * yaşam döngüsünde (üret/yenile/iptal/originler) önbelleği düşürmek için kullanılır.
     * Sağlanmadığında (birim/entegrasyon testi kurulumu) önbellek yoktur, davranış değişmez.
     */
    @Optional() private readonly publicRedis?: RandevuPublicRedisService,
  ) {}

  /**
   * Anahtar yaşam döngüsü değiştiğinde çözümleme önbelleğini ANINDA düşürür.
   * "İptal edilen key sonraki istekte 401" (KK#6) garantisi buna bağlıdır; TTL'in
   * dolmasını beklemek o kriteri ihlal ederdi. Origin listesi de önbellekte durduğu
   * için `originler_guncelle` de bu yolu kullanır.
   */
  private async apiKeyOnbellegiDusur(apiKeyHash: string | null | undefined): Promise<void> {
    if (!apiKeyHash) return;
    await this.publicRedis?.apiKeyCozumSil(apiKeyHash);
  }

  // ===========================================================================
  // randevu_ayar
  // ===========================================================================

  async ayarGetir(_user: CurrentUser) {
    return this.ayarGetirClient(this.prisma.forCurrentTenant());
  }

  /** `ayarGetir`'in tenant-client tabanlı çekirdeği — public (R4) tenantId+client ile de çağırır. */
  private async ayarGetirClient(client: TenantClient) {
    const satir = await client.randevuAyar.findFirst();
    if (!satir) return { ...AYAR_VARSAYILAN };
    return {
      randevuSuresiDk: satir.randevuSuresiDk,
      cokluCalisanAcik: satir.cokluCalisanAcik,
      onayModu: satir.onayModu,
      varsayilanDil: satir.varsayilanDil,
      spamPenceresiGun: satir.spamPenceresiGun,
      randevuOncedenAlmaDk: satir.randevuOncedenAlmaDk,
    };
  }

  async ayarGuncelle(dto: PatchRandevuAyarDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevuAyar.findFirst();
    const guncellendi = mevcut
      ? await client.randevuAyar.update({
          where: { id: mevcut.id },
          data: { ...dto, updatedBy: user.userId, updatedAt: new Date() },
        })
      : await client.randevuAyar.create({
          data: { tenantId, ...AYAR_VARSAYILAN, ...dto, updatedBy: user.userId },
        });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_ayar",
      resourceId: guncellendi.id,
      newValue: dto,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return guncellendi;
  }

  // ===========================================================================
  // randevu_calisma_saati — haftanın TAMAMI tek seferde PUT edilir
  // ===========================================================================

  async calismaSaatleriGetir(_user: CurrentUser) {
    const client = this.prisma.forCurrentTenant();
    const satirlar = await client.randevuCalismaSaati.findMany({
      orderBy: [{ gun: "asc" }, { baslangic: "asc" }],
    });
    return satirlar.map((s) => ({
      id: s.id,
      gun: s.gun,
      baslangic: dateToSaatString(s.baslangic),
      bitis: dateToSaatString(s.bitis),
    }));
  }

  async calismaSaatleriGuncelle(dto: PutCalismaSaatleriDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    // Aynı gün içindeki aralıklar birbiriyle çakışmamalı (uygulama katmanı — PRD).
    const gunGruplari = new Map<number, { baslangic: number; bitis: number }[]>();
    for (const a of dto.aralikar) {
      const baslangicDk = saatDakika(saatStringToDate(a.baslangic));
      const bitisDk = saatDakika(saatStringToDate(a.bitis));
      const liste = gunGruplari.get(a.gun) ?? [];
      for (const mevcut of liste) {
        if (aralikCakisiyorMu(baslangicDk, bitisDk, mevcut.baslangic, mevcut.bitis)) {
          throw validation(
            { aralikar: `Gün ${a.gun}: ${a.baslangic}-${a.bitis} aralığı mevcut bir aralıkla çakışıyor` },
            "Çalışma saati aralıkları çakışıyor",
          );
        }
      }
      liste.push({ baslangic: baslangicDk, bitis: bitisDk });
      gunGruplari.set(a.gun, liste);
    }

    // Daraltma uyarısı (informational — engellemez): yeni aralıklara sığmayan
    // gelecekteki aktif/beklemede randevular.
    const etkilenenRandevular = await this.daraltilanSaatlerEtkilenenRandevular(client, dto.aralikar);

    await client.$transaction([
      client.randevuCalismaSaati.deleteMany({}),
      client.randevuCalismaSaati.createMany({
        data: dto.aralikar.map((a) => ({
          tenantId,
          gun: a.gun,
          baslangic: saatStringToDate(a.baslangic),
          bitis: saatStringToDate(a.bitis),
        })),
      }),
    ]);

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_calisma_saati",
      newValue: { aralikSayisi: dto.aralikar.length },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { aralikar: dto.aralikar, etkilenenRandevular };
  }

  /** Yeni çalışma saatlerine göre "dışarıda kalacak" gelecekteki aktif/beklemede randevuları bulur. */
  private async daraltilanSaatlerEtkilenenRandevular(
    client: ReturnType<PrismaService["forCurrentTenant"]>,
    yeniAralikar: PutCalismaSaatleriDto["aralikar"],
  ) {
    const { yil, ay, gun } = istanbulSimdi();
    const bugun = new Date(Date.UTC(yil, ay - 1, gun));

    const gelecekRandevular = await client.randevu.findMany({
      where: {
        durum: { in: ["beklemede", "aktif"] },
        deletedAt: null,
        randevuTarih: { gte: bugun },
      },
      select: { id: true, randevuTarih: true, randevuSaat: true, randevuBitisSaat: true },
    });

    const gunBazliAralik = new Map<number, { baslangic: number; bitis: number }[]>();
    for (const a of yeniAralikar) {
      const liste = gunBazliAralik.get(a.gun) ?? [];
      liste.push({
        baslangic: saatDakika(saatStringToDate(a.baslangic)),
        bitis: saatDakika(saatStringToDate(a.bitis)),
      });
      gunBazliAralik.set(a.gun, liste);
    }

    const etkilenen: { id: string; tarih: string; saat: string }[] = [];
    for (const r of gelecekRandevular) {
      const gun2 = haftaGunu(r.randevuTarih);
      const baslangicDk = saatDakika(r.randevuSaat);
      const bitisDk = saatDakika(r.randevuBitisSaat);
      const aralikar = gunBazliAralik.get(gun2) ?? [];
      const sigiyorMu = aralikar.some((a) => baslangicDk >= a.baslangic && bitisDk <= a.bitis);
      if (!sigiyorMu) {
        etkilenen.push({
          id: r.id,
          tarih: dateToTarihString(r.randevuTarih),
          saat: dateToSaatString(r.randevuSaat),
        });
      }
    }
    return etkilenen;
  }

  // ===========================================================================
  // randevu_tatil
  // ===========================================================================

  async tatillerGetir(_user: CurrentUser) {
    const client = this.prisma.forCurrentTenant();
    const satirlar = await client.randevuTatil.findMany({ orderBy: { tarih: "asc" } });
    return satirlar.map((t) => ({
      id: t.id,
      tarih: dateToTarihString(t.tarih),
      aciklama: t.aciklama,
    }));
  }

  async tatilOlustur(dto: CreateTatilDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevuTatil.findFirst({
      where: { tarih: tarihStringToDate(dto.tarih) },
    });
    if (mevcut) throw conflict("Bu tarih için zaten bir tatil kaydı var");

    const tatil = await client.randevuTatil.create({
      data: {
        tenantId,
        tarih: tarihStringToDate(dto.tarih),
        aciklama: dto.aciklama ?? null,
        createdBy: user.userId,
      },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_tatil",
      resourceId: tatil.id,
      newValue: { tarih: dto.tarih, aciklama: dto.aciklama },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { id: tatil.id, tarih: dto.tarih, aciklama: tatil.aciklama };
  }

  async tatilSil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const tatil = await client.randevuTatil.findUnique({ where: { id } });
    if (!tatil) throw notFound("Tatil kaydı bulunamadı");

    await client.randevuTatil.delete({ where: { id } });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_tatil",
      resourceId: id,
      oldValue: { tarih: dateToTarihString(tatil.tarih), aciklama: tatil.aciklama },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { silindi: true };
  }

  // ===========================================================================
  // randevu_sebep (+ randevu_sebep_ceviri)
  // ===========================================================================

  async sebeplerGetir(_user: CurrentUser, aktifMi?: boolean) {
    const client = this.prisma.forCurrentTenant();
    const sebepler = await client.randevuSebep.findMany({
      where: { deletedAt: null, ...(aktifMi !== undefined ? { aktif: aktifMi } : {}) },
      orderBy: [{ sira: "asc" }, { ad: "asc" }],
    });
    return sebepler;
  }

  async sebepOlustur(dto: CreateSebepDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const sebep = await client.randevuSebep.create({
      data: { tenantId, ...dto, createdBy: user.userId, updatedBy: user.userId },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_sebep",
      resourceId: sebep.id,
      newValue: dto,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return sebep;
  }

  async sebepGuncelle(id: string, dto: UpdateSebepDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuSebep.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Sebep bulunamadı");

    const guncellendi = await client.randevuSebep.update({
      where: { id },
      data: { ...dto, updatedBy: user.userId, updatedAt: new Date() },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_sebep",
      resourceId: id,
      oldValue: eski,
      newValue: guncellendi,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return guncellendi;
  }

  async sebepSil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuSebep.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Sebep bulunamadı");

    await client.randevuSebep.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: user.userId, updatedAt: new Date() },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_sebep",
      resourceId: id,
      oldValue: eski,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { silindi: true };
  }

  async sebepCevirileriGetir(sebepId: string, _user: CurrentUser) {
    const client = this.prisma.forCurrentTenant();
    const sebep = await client.randevuSebep.findFirst({ where: { id: sebepId, deletedAt: null } });
    if (!sebep) throw notFound("Sebep bulunamadı");

    return client.randevuSebepCeviri.findMany({
      where: { sebepId },
      orderBy: { dilKodu: "asc" },
    });
  }

  async sebepCeviriUpsert(dto: UpsertSebepCeviriDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const sebep = await client.randevuSebep.findFirst({ where: { id: dto.sebepId, deletedAt: null } });
    if (!sebep) throw notFound("Sebep bulunamadı");

    const ceviri = await client.randevuSebepCeviri.upsert({
      where: { sebepId_dilKodu: { sebepId: dto.sebepId, dilKodu: dto.dilKodu } },
      update: { ad: dto.ad, updatedAt: new Date() },
      create: { tenantId, sebepId: dto.sebepId, dilKodu: dto.dilKodu, ad: dto.ad },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_sebep_ceviri",
      resourceId: ceviri.id,
      newValue: dto,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return ceviri;
  }

  // ===========================================================================
  // randevu_calisan
  // ===========================================================================

  async calisanlarGetir(_user: CurrentUser, aktifMi?: boolean) {
    const client = this.prisma.forCurrentTenant();
    return client.randevuCalisan.findMany({
      where: { deletedAt: null, ...(aktifMi !== undefined ? { aktif: aktifMi } : {}) },
      orderBy: [{ sira: "asc" }, { ad: "asc" }],
    });
  }

  async calisanOlustur(dto: CreateCalisanDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();
    const calisan = await client.randevuCalisan.create({ data: { tenantId, ...dto } });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_calisan",
      resourceId: calisan.id,
      newValue: dto,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return calisan;
  }

  async calisanGuncelle(id: string, dto: UpdateCalisanDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuCalisan.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Çalışan bulunamadı");

    const guncellendi = await client.randevuCalisan.update({
      where: { id },
      data: { ...dto, updatedAt: new Date() },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_calisan",
      resourceId: id,
      oldValue: eski,
      newValue: guncellendi,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return guncellendi;
  }

  async calisanSil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuCalisan.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Çalışan bulunamadı");

    await client.randevuCalisan.update({
      where: { id },
      data: { deletedAt: new Date(), updatedAt: new Date() },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_calisan",
      resourceId: id,
      oldValue: eski,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return { silindi: true };
  }

  // ===========================================================================
  // randevu_etiket
  // ===========================================================================

  async etiketlerGetir(_user: CurrentUser, aktifMi?: boolean) {
    const client = this.prisma.forCurrentTenant();
    return client.randevuEtiket.findMany({
      where: { deletedAt: null, ...(aktifMi !== undefined ? { aktif: aktifMi } : {}) },
      orderBy: [{ sira: "asc" }, { ad: "asc" }],
    });
  }

  async etiketOlustur(dto: CreateEtiketDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();
    const etiket = await client.randevuEtiket.create({
      data: { tenantId, ...dto, renk: dto.renk ?? null },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_etiket",
      resourceId: etiket.id,
      newValue: dto,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return etiket;
  }

  async etiketGuncelle(id: string, dto: UpdateEtiketDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuEtiket.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Etiket bulunamadı");

    const guncellendi = await client.randevuEtiket.update({
      where: { id },
      data: { ...dto, updatedAt: new Date() },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_etiket",
      resourceId: id,
      oldValue: eski,
      newValue: guncellendi,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return guncellendi;
  }

  async etiketSil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuEtiket.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Etiket bulunamadı");

    await client.randevuEtiket.update({
      where: { id },
      data: { deletedAt: new Date(), updatedAt: new Date() },
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_etiket",
      resourceId: id,
      oldValue: eski,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return { silindi: true };
  }

  // ===========================================================================
  // randevu_dil — en az 1 dil zorunlu; (tenant) başına tek varsayılan
  // ===========================================================================

  async dillerGetir(_user: CurrentUser) {
    const client = this.prisma.forCurrentTenant();
    return client.randevuDil.findMany({ orderBy: [{ varsayilan: "desc" }, { dilKodu: "asc" }] });
  }

  /**
   * POST — upsert semantiği: aynı `dilKodu` varsa günceller (PRD endpoint
   * tablosunda ayrı bir PATCH ucu yok; UNIQUE(tenant,dilKodu) zaten bunu
   * doğal bir upsert anahtarı yapıyor). `varsayilan=true` verilirse önceki
   * varsayılan dil aynı transaction'da false'a çekilir (partial unique index
   * yalnız tek varsayılan'a izin verir).
   */
  async dilOlustur(dto: CreateDilDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const dil = await client.$transaction(async (tx) => {
      if (dto.varsayilan) {
        await tx.randevuDil.updateMany({
          where: { varsayilan: true, dilKodu: { not: dto.dilKodu } },
          data: { varsayilan: false },
        });
      }
      return tx.randevuDil.upsert({
        where: { tenantId_dilKodu: { tenantId, dilKodu: dto.dilKodu } },
        update: { ad: dto.ad, aktif: dto.aktif, varsayilan: dto.varsayilan, updatedAt: new Date() },
        create: { tenantId, ...dto },
      });
    });

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_dil",
      resourceId: dil.id,
      newValue: dto,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return dil;
  }

  async dilSil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const dil = await client.randevuDil.findUnique({ where: { id } });
    if (!dil) throw notFound("Dil bulunamadı");

    const toplamDil = await client.randevuDil.count();
    if (toplamDil <= 1) {
      throw validation({ dil: "En az 1 dil tanımlı kalmalı" }, "Son dil silinemez");
    }

    await client.randevuDil.delete({ where: { id } });

    // Silinen dil varsayılansa, kalan dillerden birini (varsa) yeni varsayılan yap.
    if (dil.varsayilan) {
      const yeniVarsayilan = await client.randevuDil.findFirst({ orderBy: { dilKodu: "asc" } });
      if (yeniVarsayilan) {
        await client.randevuDil.update({ where: { id: yeniVarsayilan.id }, data: { varsayilan: true } });
      }
    }

    await this.audit.log({
      action: "randevu.ayarlar.duzenle",
      resourceType: "randevu_dil",
      resourceId: id,
      oldValue: { dilKodu: dil.dilKodu, ad: dil.ad },
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    return { silindi: true };
  }

  // ===========================================================================
  // Hub + Takvim — OKUMA (yazma R2'de)
  // ===========================================================================

  /** GET /randevu/ozet — KPI + bugünün randevu listesi. */
  async ozet(user: CurrentUser) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();
    const { yil, ay, gun, saatDk } = istanbulSimdi();
    const bugun = tarihStringToDate(`${yil}-${String(ay).padStart(2, "0")}-${String(gun).padStart(2, "0")}`);

    const haftaBasi = new Date(bugun);
    haftaBasi.setUTCDate(haftaBasi.getUTCDate() - haftaBasi.getUTCDay());
    const ayBasi = new Date(Date.UTC(yil, ay - 1, 1));

    const [bugunkuRandevular, bekleyenSayisi, haftaSayisi, aySayisi] = await Promise.all([
      client.randevu.findMany({
        where: { randevuTarih: bugun, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
        orderBy: { randevuSaat: "asc" },
      }),
      client.randevu.count({ where: { durum: "beklemede", deletedAt: null } }),
      client.randevu.count({
        where: { randevuTarih: { gte: haftaBasi }, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
      }),
      client.randevu.count({
        where: { randevuTarih: { gte: ayBasi }, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
      }),
    ]);

    const olusturanHaritasi = await this.olusturanHaritasi(client, bugunkuRandevular.map((r) => r.createdBy));

    const randevular = await Promise.all(
      bugunkuRandevular.map(async (r) => ({
        id: r.id,
        saat: dateToSaatString(r.randevuSaat),
        bitisSaat: dateToSaatString(r.randevuBitisSaat),
        kisiAd: await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: r.id }, r.kisiAdSifreli),
        kisiSoyad: await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: r.id }, r.kisiSoyadSifreli),
        sebep: r.sebepAd,
        durum: r.durum,
        kaynak: r.kaynak,
        olusturan: olusturanHaritasi(r.createdBy, r.kaynak),
      })),
    );

    const kalan = randevular.filter((r) => saatDakika(saatStringToDate(r.saat)) >= saatDk);
    const sonraki = kalan[0] ?? null;

    return {
      kpi: {
        bugun: randevular.length,
        kalan: kalan.length,
        bekleyen: bekleyenSayisi,
        hafta: haftaSayisi,
        ay: aySayisi,
        sonraki: sonraki
          ? { saat: sonraki.saat, kisi: `${sonraki.kisiAd} ${sonraki.kisiSoyad}`, sebep: sonraki.sebep }
          : null,
      },
      randevular,
    };
  }

  /** GET /randevu/takvim?ay=YYYY-MM — gün bazlı dolu/randevuSayisi (N+1 yok). */
  async takvim(user: CurrentUser, ay: string) {
    const client = this.prisma.forCurrentTenant();
    const [yilStr, ayStr] = ay.split("-");
    const yil = Number(yilStr);
    const ayNo = Number(ayStr);
    const ayBasi = new Date(Date.UTC(yil, ayNo - 1, 1));
    const ayBitisi = new Date(Date.UTC(yil, ayNo, 1)); // dahil değil

    const [calismaSaatleri, tatiller, randevuGruplari, ayarlar] = await Promise.all([
      client.randevuCalismaSaati.findMany(),
      client.randevuTatil.findMany({ where: { tarih: { gte: ayBasi, lt: ayBitisi } } }),
      client.randevu.groupBy({
        by: ["randevuTarih"],
        where: { randevuTarih: { gte: ayBasi, lt: ayBitisi }, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
        _count: { _all: true },
      }),
      this.ayarGetir(user),
    ]);

    const tatilGunleri = new Set(tatiller.map((t) => dateToTarihString(t.tarih)));
    const sayimHaritasi = new Map(randevuGruplari.map((g) => [dateToTarihString(g.randevuTarih), g._count._all]));
    const gunBazliAralik = new Map<number, { baslangic: number; bitis: number }[]>();
    for (const s of calismaSaatleri) {
      const liste = gunBazliAralik.get(s.gun) ?? [];
      liste.push({ baslangic: saatDakika(s.baslangic), bitis: saatDakika(s.bitis) });
      gunBazliAralik.set(s.gun, liste);
    }

    const gunler: Record<string, { dolu: boolean; randevuSayisi: number }> = {};
    const gunSayisi = new Date(Date.UTC(yil, ayNo, 0)).getUTCDate();
    for (let g = 1; g <= gunSayisi; g++) {
      const tarih = new Date(Date.UTC(yil, ayNo - 1, g));
      const tarihStr = dateToTarihString(tarih);
      const randevuSayisi = sayimHaritasi.get(tarihStr) ?? 0;

      if (tatilGunleri.has(tarihStr)) {
        gunler[tarihStr] = { dolu: false, randevuSayisi };
        continue;
      }
      const aralikar = gunBazliAralik.get(haftaGunu(tarih)) ?? [];
      const toplamSlot = aralikar.reduce(
        (n, a) => n + Math.floor((a.bitis - a.baslangic) / ayarlar.randevuSuresiDk),
        0,
      );
      gunler[tarihStr] = { dolu: toplamSlot > 0 && randevuSayisi >= toplamSlot, randevuSayisi };
    }

    return { gunler };
  }

  /** GET /randevu/gun?tarih=YYYY-MM-DD — çalışma aralıkları + slot bazlı müsaitlik. */
  async gun(user: CurrentUser, tarihStr: string) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();
    const tarih = tarihStringToDate(tarihStr);
    const ayarlar = await this.ayarGetir(user);

    const tatil = await client.randevuTatil.findFirst({ where: { tarih } });
    const calismaSaatleri = tatil
      ? []
      : await client.randevuCalismaSaati.findMany({ where: { gun: haftaGunu(tarih) }, orderBy: { baslangic: "asc" } });

    const aralikar = calismaSaatleri.map((s) => ({
      baslangic: dateToSaatString(s.baslangic),
      bitis: dateToSaatString(s.bitis),
    }));

    const doluRandevular = await client.randevu.findMany({
      where: { randevuTarih: tarih, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
    });

    const { yil, ay, gun, saatDk: simdiDk } = istanbulSimdi();
    const bugunMu = tarihStr === `${yil}-${String(ay).padStart(2, "0")}-${String(gun).padStart(2, "0")}`;
    const simdiAn = new Date();

    const slotlar: { saat: string; dolu: boolean; randevu: unknown }[] = [];
    for (const s of calismaSaatleri) {
      const baslangicDk = saatDakika(s.baslangic);
      const bitisDk = saatDakika(s.bitis);
      for (let slotDk = baslangicDk; slotDk + ayarlar.randevuSuresiDk <= bitisDk; slotDk += ayarlar.randevuSuresiDk) {
        const slotBitisDk = slotDk + ayarlar.randevuSuresiDk;

        // Geçmiş saat + minimum önceden alma (yalnız bugün için pratik anlamı var,
        // ama genel formül her gün için doğru çalışır — istanbulAni gerçek ana çevirir).
        const slotAni = istanbulAni(tarih, slotDk);
        const minimumAn = new Date(simdiAn.getTime() + ayarlar.randevuOncedenAlmaDk * 60_000);
        if (bugunMu && slotDk < simdiDk) continue;
        if (slotAni < minimumAn) continue;

        const cakisan = doluRandevular.find((r) =>
          aralikCakisiyorMu(slotDk, slotBitisDk, saatDakika(r.randevuSaat), saatDakika(r.randevuBitisSaat)),
        );

        let randevuOzet: unknown = null;
        if (cakisan) {
          randevuOzet = {
            id: cakisan.id,
            kisiAd: await this.crypto.coz(
              tenantId,
              { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: cakisan.id },
              cakisan.kisiAdSifreli,
            ),
            kisiSoyad: await this.crypto.coz(
              tenantId,
              { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: cakisan.id },
              cakisan.kisiSoyadSifreli,
            ),
            sebep: cakisan.sebepAd,
            kaynak: cakisan.kaynak,
            durum: cakisan.durum,
          };
        }

        slotlar.push({ saat: dateToSaatString(dakikaSaat(slotDk)), dolu: !!cakisan, randevu: randevuOzet });
      }
    }

    return {
      tarih: tarihStr,
      aralikar,
      randevuSuresiDk: ayarlar.randevuSuresiDk,
      slotlar,
    };
  }

  /** createdBy → görünen ad ("Web sitesinden" veya kullanıcı adı) — N+1 önler. */
  private async olusturanHaritasi(
    client: ReturnType<PrismaService["forCurrentTenant"]>,
    createdByIds: (string | null)[],
  ) {
    const idler = [...new Set(createdByIds.filter((id): id is string => !!id))];
    const kullanicilar = idler.length
      ? await client.user.findMany({ where: { id: { in: idler } }, select: { id: true, ad: true } })
      : [];
    const harita = new Map(kullanicilar.map((k) => [k.id, k.ad]));
    return (createdBy: string | null, kaynak: string) =>
      !createdBy || kaynak === "api" ? "Web sitesinden" : (harita.get(createdBy) ?? "Bilinmeyen");
  }

  // ===========================================================================
  // R2 — ortak yardımcılar (slot geçerlilik, EXCLUDE yakalama, KVKK/etiket/sebep doğrulama)
  // ===========================================================================

  /**
   * Slot geçerlilik (a)-(d) — PRD "Public API Auth zinciri #6" ile aynı kurallar,
   * panel için (d)+"geçmiş" tek bir bilgilendirici `gecmisUyari` bayrağına indirgenir
   * (PRD: "Panel POST'ta (a)-(d) kontrolleri aynen uygulanır, geçmiş tarih/saat
   * kontrolü panelde sadece uyarıya dönüşür (engellemez)"). R4 (public) bu bayrağı
   * sert 422'ye çevirecek ayrı bir sarmalayıcı yazacaktır — bu metot panel-only'dir.
   * (a) çalışma aralığı içi + (c) grid'e hizalı tek kontrolde birleşti; (b) tatil.
   */
  private async slotGecerliligiDogrula(
    client: TenantClient,
    tarih: Date,
    saatDk: number,
    suresiDk: number,
    ayarlar: Awaited<ReturnType<RandevuService["ayarGetir"]>>,
  ): Promise<{ gecmisUyari: boolean }> {
    const tatil = await client.randevuTatil.findFirst({ where: { tarih } });
    if (tatil) {
      throw new AppError("SLOT_GECERSIZ", "Seçilen gün tatil olarak işaretlenmiş", undefined, 422);
    }

    const bitisDk = saatDk + suresiDk;
    const calismaSaatleri = await client.randevuCalismaSaati.findMany({ where: { gun: haftaGunu(tarih) } });
    const uygunAralikVarMi = calismaSaatleri.some((s) => {
      const aBaslangicDk = saatDakika(s.baslangic);
      const aBitisDk = saatDakika(s.bitis);
      return saatDk >= aBaslangicDk && bitisDk <= aBitisDk && (saatDk - aBaslangicDk) % suresiDk === 0;
    });
    if (!uygunAralikVarMi) {
      throw new AppError(
        "SLOT_GECERSIZ",
        "Seçilen saat çalışma saatleri dışında veya randevu süresine hizalı değil",
        undefined,
        422,
      );
    }

    const slotAni = istanbulAni(tarih, saatDk);
    const minimumAn = new Date(Date.now() + ayarlar.randevuOncedenAlmaDk * 60_000);
    return { gecmisUyari: slotAni < minimumAn };
  }

  /** Postgres EXCLUDE ihlalini (randevu_slot_cakisma) tanır — Prisma'nın bilmediği raw kısıt. */
  private exclusionViolationMi(hata: unknown): boolean {
    if (!hata || typeof hata !== "object") return false;
    const err = hata as { code?: string; message?: string; meta?: { code?: string; message?: string } };
    if (err.meta?.code === "23P01") return true;
    const mesaj = `${err.message ?? ""} ${err.meta?.message ?? ""}`;
    return mesaj.includes("randevu_slot_cakisma") || mesaj.includes("exclusion constraint");
  }

  private async sebepDogrula(
    client: TenantClient,
    sebepId: string | null,
  ): Promise<{ ad: string; ozelNitelikli: boolean } | null> {
    if (!sebepId) return null;
    const sebep = await client.randevuSebep.findFirst({ where: { id: sebepId } });
    return sebep ? { ad: sebep.ad, ozelNitelikli: sebep.ozelNitelikli } : null;
  }

  private async calisanDogrula(client: TenantClient, calisanId: string): Promise<void> {
    const calisan = await client.randevuCalisan.findFirst({ where: { id: calisanId, deletedAt: null } });
    if (!calisan) throw validation({ calisanId: "Çalışan bulunamadı" }, "Geçersiz çalışan");
  }

  private async etiketleriDogrula(client: TenantClient, etiketIdler: string[]): Promise<void> {
    if (!etiketIdler.length) return;
    const sayim = await client.randevuEtiket.count({ where: { id: { in: etiketIdler }, deletedAt: null } });
    if (sayim !== etiketIdler.length) {
      throw validation({ etiketIdler: "Bir veya daha fazla etiket bulunamadı" }, "Geçersiz etiket");
    }
  }

  /**
   * Aydınlatma her randevuda zorunlu (PRD KK#6/#3). Referans metin önce firmanın
   * kendi (RLS'li) kayıtlarında aranır; yoksa platform varsayılanına (`tenant_id
   * NULL`) `prisma.admin` ile bakılır — bu YALNIZ bulunursa bypass sayılır ve
   * audit'e yazılır (PRD "Bypass sorgusu audit'e yazılır", Mimari #9 precedent'i).
   */
  private async kvkkMetinReferansDogrula(
    client: TenantClient,
    tenantId: string,
    userId: string | null,
    metinId: string,
    tur: "aydinlatma" | "acik_riza",
  ): Promise<void> {
    const kendi = await client.randevuKvkkMetin.findFirst({ where: { id: metinId, tur } });
    if (kendi) return;

    const platform = await this.prisma.admin.randevuKvkkMetin.findFirst({
      where: { id: metinId, tur, tenantId: null },
    });
    if (!platform) {
      throw new AppError("METIN_REFERANS_GECERSIZ", "Geçersiz KVKK metin referansı", undefined, 422);
    }

    await this.audit.log({
      action: "core.randevu.kvkk_bypass_okuma",
      resourceType: "randevu_kvkk_metin",
      resourceId: metinId,
      actorUserId: userId,
      tenantId,
      isRlsBypass: true,
    });
  }

  private async aydinlatmaKvkkDogrula(
    client: TenantClient,
    tenantId: string,
    userId: string | null,
    onay: boolean,
    metinId: string,
  ): Promise<void> {
    if (onay !== true) {
      throw new AppError("AYDINLATMA_ONAY_YOK", "Aydınlatma metni onayı gereklidir", undefined, 422);
    }
    await this.kvkkMetinReferansDogrula(client, tenantId, userId, metinId, "aydinlatma");
  }

  private async acikRizaKvkkDogrula(
    client: TenantClient,
    tenantId: string,
    userId: string | null,
    ozelNitelikli: boolean,
    onay: boolean | undefined,
    metinId: string | null | undefined,
  ): Promise<void> {
    if (!ozelNitelikli) return;
    if (onay !== true || !metinId) {
      throw new AppError("ACIK_RIZA_YOK", "Özel nitelikli sebep için açık rıza onayı gereklidir", undefined, 422);
    }
    await this.kvkkMetinReferansDogrula(client, tenantId, userId, metinId, "acik_riza");
  }

  /** aynı `kisi_telefon_hmac`'e sahip diğer randevular (CRM geçmişi, PRD Mimari #18). */
  private async crmGecmisi(client: TenantClient, telefonHmac: string, haricId: string) {
    const gecmis = await client.randevu.findMany({
      where: { kisiTelefonHmac: telefonHmac, id: { not: haricId }, deletedAt: null },
      orderBy: [{ randevuTarih: "desc" }, { randevuSaat: "desc" }],
      take: 5,
    });
    return gecmis.map((g) => ({
      id: g.id,
      tarih: dateToTarihString(g.randevuTarih),
      saat: dateToSaatString(g.randevuSaat),
      sebep: g.sebepAd,
      durum: g.durum,
    }));
  }

  /** Liste/talep satırlarını (PII çözülmüş + etiket + çalışan + oluşturan) tek seferde özetler — N+1 önler. */
  private async satirlariOzetle(client: TenantClient, tenantId: string, satirlar: { id: string; randevuTarih: Date; randevuSaat: Date; randevuBitisSaat: Date; kisiAdSifreli: string; kisiSoyadSifreli: string; kisiTelefonSifreli: string; sebepAd: string | null; kaynak: string; durum: string; calisanId: string | null; createdBy: string | null; notSifreli: string | null }[]) {
    const ids = satirlar.map((s) => s.id);
    const iliskiler = ids.length
      ? await client.randevuEtiketIliskisi.findMany({ where: { randevuId: { in: ids } }, include: { etiket: true } })
      : [];
    const etiketHaritasi = new Map<string, { id: string; ad: string; renk: string | null }[]>();
    for (const il of iliskiler) {
      const liste = etiketHaritasi.get(il.randevuId) ?? [];
      liste.push({ id: il.etiket.id, ad: il.etiket.ad, renk: il.etiket.renk });
      etiketHaritasi.set(il.randevuId, liste);
    }

    const calisanIdler = [...new Set(satirlar.map((s) => s.calisanId).filter((x): x is string => !!x))];
    const calisanlar = calisanIdler.length
      ? await client.randevuCalisan.findMany({ where: { id: { in: calisanIdler } } })
      : [];
    const calisanHaritasi = new Map(calisanlar.map((c) => [c.id, c.ad]));
    const olusturanFn = await this.olusturanHaritasi(client, satirlar.map((s) => s.createdBy));

    return Promise.all(
      satirlar.map(async (r) => ({
        id: r.id,
        tarih: dateToTarihString(r.randevuTarih),
        saat: dateToSaatString(r.randevuSaat),
        bitisSaat: dateToSaatString(r.randevuBitisSaat),
        kisiAd: await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: r.id }, r.kisiAdSifreli),
        kisiSoyad: await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: r.id }, r.kisiSoyadSifreli),
        telefon: telefonGoruntuleFormati(
          await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: r.id }, r.kisiTelefonSifreli),
        ),
        sebep: r.sebepAd,
        kaynak: r.kaynak,
        durum: r.durum,
        calisanId: r.calisanId,
        calisan: r.calisanId ? (calisanHaritasi.get(r.calisanId) ?? null) : null,
        etiketler: etiketHaritasi.get(r.id) ?? [],
        not: r.notSifreli
          ? await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "not_sifreli", satirId: r.id }, r.notSifreli)
          : null,
        olusturan: olusturanFn(r.createdBy, r.kaynak),
      })),
    );
  }

  // ===========================================================================
  // R2 — randevu oluştur/düzenle/iptal/onayla/reddet/tamamla/gelmedi
  // ===========================================================================

  /** POST /randevu — panel oluşturma. PII şifreli, telefon HMAC'li, EXCLUDE→409 SLOT_DOLU. */
  async randevuOlustur(dto: CreateRandevuDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const telefonE164 = telefonNormalizeEt(dto.telefon);
    if (!telefonE164) {
      throw new AppError(
        "TELEFON_FORMAT",
        "Geçersiz telefon numarası. Lütfen +90 ile başlayan 10 haneli numaranızı girin.",
        undefined,
        422,
      );
    }

    const sebep = await this.sebepDogrula(client, dto.sebepId ?? null);
    if (dto.sebepId && !sebep) throw validation({ sebepId: "Sebep bulunamadı" }, "Geçersiz sebep");
    if (!dto.sebepId && !dto.digerSebep) {
      throw validation({ sebep: "Sebep seçilmeli veya 'diğer' açıklaması girilmeli" }, "Randevu sebebi eksik");
    }
    if (dto.calisanId) await this.calisanDogrula(client, dto.calisanId);
    await this.etiketleriDogrula(client, dto.etiketIdler ?? []);

    await this.aydinlatmaKvkkDogrula(client, tenantId, user.userId, dto.aydinlatmaOnay, dto.aydinlatmaMetinId);
    const ozelNitelikli = sebep?.ozelNitelikli ?? false;
    await this.acikRizaKvkkDogrula(client, tenantId, user.userId, ozelNitelikli, dto.acikRizaOnay, dto.acikRizaMetinId);

    const ayarlar = await this.ayarGetir(user);
    const tarih = tarihStringToDate(dto.tarih);
    const saatDk = saatDakika(saatStringToDate(dto.saat));
    const { gecmisUyari } = await this.slotGecerliligiDogrula(client, tarih, saatDk, ayarlar.randevuSuresiDk, ayarlar);

    const id = this.crypto.yeniSatirId();
    const simdi = new Date();
    const [kisiAdSifreli, kisiSoyadSifreli, kisiTelefonSifreli, kisiTelefonHmac, digerSebepSifreli, notSifreli] =
      await Promise.all([
        this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: id }, dto.ad),
        this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: id }, dto.soyad),
        this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: id }, telefonE164),
        this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", telefonE164),
        dto.digerSebep
          ? this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "diger_sebep_sifreli", satirId: id }, dto.digerSebep)
          : Promise.resolve(null),
        dto.not
          ? this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "not_sifreli", satirId: id }, dto.not)
          : Promise.resolve(null),
      ]);

    const durum = ayarlar.onayModu === "manuel" ? ("beklemede" as const) : ("aktif" as const);

    let randevu;
    try {
      randevu = await client.randevu.create({
        data: {
          id,
          tenantId,
          kisiAdSifreli,
          kisiSoyadSifreli,
          kisiTelefonSifreli,
          kisiTelefonHmac,
          randevuTarih: tarih,
          randevuSaat: saatStringToDate(dto.saat),
          randevuBitisSaat: dakikaSaat(saatDk + ayarlar.randevuSuresiDk),
          sebepId: dto.sebepId ?? null,
          sebepAd: sebep?.ad ?? null,
          digerSebepSifreli,
          durum,
          kaynak: "panel",
          cakismayaIzin: dto.cakismayaIzin ?? false,
          aydinlatmaOnay: true,
          aydinlatmaOnayTarihi: simdi,
          aydinlatmaMetinId: dto.aydinlatmaMetinId,
          acikRizaOnay: ozelNitelikli ? true : null,
          acikRizaOnayTarihi: ozelNitelikli ? simdi : null,
          acikRizaMetinId: ozelNitelikli ? (dto.acikRizaMetinId ?? null) : null,
          createdBy: user.userId,
          calisanId: dto.calisanId ?? null,
          notSifreli,
        },
      });
    } catch (hata) {
      if (this.exclusionViolationMi(hata)) {
        throw new AppError("SLOT_DOLU", "Bu saat aralığında zaten aktif/beklemede bir randevu var", undefined, 409);
      }
      throw hata;
    }

    if (dto.etiketIdler?.length) {
      await client.randevuEtiketIliskisi.createMany({
        data: dto.etiketIdler.map((etiketId) => ({ tenantId, randevuId: randevu.id, etiketId })),
      });
    }

    await this.audit.log({
      action: "randevu.randevu.olustur",
      resourceType: "randevu",
      resourceId: randevu.id,
      newValue: { tarih: dto.tarih, saat: dto.saat, durum, kaynak: "panel", cakismayaIzin: randevu.cakismayaIzin },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    this.realtime.emitToTenant(tenantId, durum === "beklemede" ? "randevu.randevu.beklemede" : "randevu.randevu.yeni", {
      id: randevu.id,
      saat: dto.saat,
      durum,
    });

    return { id: randevu.id, durum, gecmisUyari };
  }

  /** PATCH /randevu/:id — tarih/saat dahil tam düzenleme (yalnız panel). */
  async randevuGuncelle(id: string, dto: UpdateRandevuDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevu.findFirst({ where: { id, deletedAt: null } });
    if (!mevcut) throw notFound("Randevu bulunamadı");
    if (["tamamlandi", "gelmedi", "iptal"].includes(mevcut.durum)) {
      throw conflict("Sonlanmış bir randevu düzenlenemez");
    }

    const ayarlar = await this.ayarGetir(user);
    const degisenAlanlar: string[] = [];
    const data: Record<string, unknown> = {};

    let telefonE164: string | null = null;
    if (dto.telefon !== undefined) {
      telefonE164 = telefonNormalizeEt(dto.telefon);
      if (!telefonE164) {
        throw new AppError(
          "TELEFON_FORMAT",
          "Geçersiz telefon numarası. Lütfen +90 ile başlayan 10 haneli numaranızı girin.",
          undefined,
          422,
        );
      }
    }

    if (dto.ad !== undefined) {
      data.kisiAdSifreli = await this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: id }, dto.ad);
      degisenAlanlar.push("ad");
    }
    if (dto.soyad !== undefined) {
      data.kisiSoyadSifreli = await this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: id }, dto.soyad);
      degisenAlanlar.push("soyad");
    }
    if (telefonE164) {
      data.kisiTelefonSifreli = await this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: id }, telefonE164);
      data.kisiTelefonHmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", telefonE164);
      degisenAlanlar.push("telefon");
    }
    if (dto.not !== undefined) {
      data.notSifreli = dto.not ? await this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "not_sifreli", satirId: id }, dto.not) : null;
      degisenAlanlar.push("not");
    }
    if (dto.digerSebep !== undefined) {
      data.digerSebepSifreli = dto.digerSebep
        ? await this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "diger_sebep_sifreli", satirId: id }, dto.digerSebep)
        : null;
      degisenAlanlar.push("digerSebep");
    }

    if (dto.sebepId !== undefined) {
      const sebep = await this.sebepDogrula(client, dto.sebepId);
      if (dto.sebepId && !sebep) throw validation({ sebepId: "Sebep bulunamadı" }, "Geçersiz sebep");
      data.sebepId = dto.sebepId;
      data.sebepAd = sebep?.ad ?? null;
      degisenAlanlar.push("sebepId");

      // Sebep özel-nitelikliye DÖNÜYORSA ve daha önce açık rıza alınmamışsa yeniden onay zorunlu
      // (PRD "KVKK kenar durumu"). Halihazırda açık rıza varsa (aynı kişi için zaten alınmış)
      // veya yeni sebep özel nitelikli değilse mevcut onay/ispat zinciri dokunulmadan kalır.
      const yeniOzelNitelikli = sebep?.ozelNitelikli ?? false;
      const halihazirdaAcikRizaVar = mevcut.acikRizaOnay === true;
      if (yeniOzelNitelikli && !halihazirdaAcikRizaVar) {
        if (dto.acikRizaOnay !== true || !dto.acikRizaMetinId) {
          throw new AppError("ACIK_RIZA_YOK", "Özel nitelikli sebep için açık rıza onayı gereklidir", undefined, 422);
        }
        await this.kvkkMetinReferansDogrula(client, tenantId, user.userId, dto.acikRizaMetinId, "acik_riza");
        data.acikRizaOnay = true;
        data.acikRizaOnayTarihi = new Date();
        data.acikRizaMetinId = dto.acikRizaMetinId;
      }
    }

    if (dto.calisanId !== undefined) {
      if (dto.calisanId) await this.calisanDogrula(client, dto.calisanId);
      data.calisanId = dto.calisanId;
      degisenAlanlar.push("calisanId");
    }

    const tarihSaatDegisti = dto.tarih !== undefined || dto.saat !== undefined;
    let gecmisUyari = false;
    if (tarihSaatDegisti) {
      const yeniTarihStr = dto.tarih ?? dateToTarihString(mevcut.randevuTarih);
      const yeniSaatStr = dto.saat ?? dateToSaatString(mevcut.randevuSaat);
      const tarih = tarihStringToDate(yeniTarihStr);
      const saatDk = saatDakika(saatStringToDate(yeniSaatStr));
      const kontrol = await this.slotGecerliligiDogrula(client, tarih, saatDk, ayarlar.randevuSuresiDk, ayarlar);
      gecmisUyari = kontrol.gecmisUyari;
      data.randevuTarih = tarih;
      data.randevuSaat = saatStringToDate(yeniSaatStr);
      data.randevuBitisSaat = dakikaSaat(saatDk + ayarlar.randevuSuresiDk);
      data.cakismayaIzin = dto.cakismayaIzin ?? false;
      degisenAlanlar.push("tarihSaat");
    } else if (dto.cakismayaIzin !== undefined) {
      data.cakismayaIzin = dto.cakismayaIzin;
      degisenAlanlar.push("cakismayaIzin");
    }

    let guncellenen;
    try {
      guncellenen = await client.randevu.update({ where: { id }, data });
    } catch (hata) {
      if (this.exclusionViolationMi(hata)) {
        throw new AppError("SLOT_DOLU", "Bu saat aralığında zaten aktif/beklemede bir randevu var", undefined, 409);
      }
      throw hata;
    }

    if (dto.etiketIdler !== undefined) {
      await this.etiketleriDogrula(client, dto.etiketIdler);
      await client.$transaction([
        client.randevuEtiketIliskisi.deleteMany({ where: { randevuId: id } }),
        ...(dto.etiketIdler.length
          ? [
              client.randevuEtiketIliskisi.createMany({
                data: dto.etiketIdler.map((etiketId) => ({ tenantId, randevuId: id, etiketId })),
              }),
            ]
          : []),
      ]);
      degisenAlanlar.push("etiketIdler");
    }

    await this.audit.log({
      action: "randevu.randevu.duzenle",
      resourceType: "randevu",
      resourceId: id,
      newValue: { degisenAlanlar },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { id: guncellenen.id, durum: guncellenen.durum, gecmisUyari };
  }

  /** POST /randevu/:id/iptal — panel iptali (mevcut randevu silinmez, durum=iptal). */
  async randevuIptal(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevu.findFirst({ where: { id, deletedAt: null } });
    if (!mevcut) throw notFound("Randevu bulunamadı");
    if (["tamamlandi", "gelmedi", "iptal"].includes(mevcut.durum)) {
      throw conflict("Bu randevu zaten sonlanmış");
    }

    await client.randevu.update({
      where: { id },
      data: { durum: "iptal", iptalEden: user.userId, iptalTarihi: new Date() },
    });

    await this.audit.log({
      action: "randevu.randevu.iptal",
      resourceType: "randevu",
      resourceId: id,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    this.realtime.emitToTenant(tenantId, "randevu.randevu.iptal", { id });

    return { id, durum: "iptal" };
  }

  /** POST /randevu/:id/onayla — yalnız beklemede → aktif (manuel onay modu talepleri). */
  async randevuOnayla(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevu.findFirst({ where: { id, deletedAt: null } });
    if (!mevcut) throw notFound("Randevu bulunamadı");
    if (mevcut.durum !== "beklemede") throw conflict("Yalnız onay bekleyen randevular onaylanabilir");

    await client.randevu.update({ where: { id }, data: { durum: "aktif" } });

    await this.audit.log({
      action: "randevu.randevu.onayla",
      resourceType: "randevu",
      resourceId: id,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    this.realtime.emitToTenant(tenantId, "randevu.randevu.onaylandi", { id });

    return { id, durum: "aktif" };
  }

  /** POST /randevu/:id/reddet — yalnız beklemede → iptal (ops. sebep yalnız audit meta'da). */
  async randevuReddet(id: string, dto: ReddetRandevuDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevu.findFirst({ where: { id, deletedAt: null } });
    if (!mevcut) throw notFound("Randevu bulunamadı");
    if (mevcut.durum !== "beklemede") throw conflict("Yalnız onay bekleyen randevular reddedilebilir");

    await client.randevu.update({
      where: { id },
      data: { durum: "iptal", iptalEden: user.userId, iptalTarihi: new Date() },
    });

    await this.audit.log({
      action: "randevu.randevu.reddet",
      resourceType: "randevu",
      resourceId: id,
      newValue: { sebep: dto.sebep ?? null },
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    this.realtime.emitToTenant(tenantId, "randevu.randevu.iptal", { id });

    return { id, durum: "iptal" };
  }

  /** POST /randevu/:id/tamamla — tamamlama notu (şifreli) + ops. takip randevusu (v1.8). */
  async randevuTamamla(id: string, dto: TamamlaRandevuDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevu.findFirst({ where: { id, deletedAt: null } });
    if (!mevcut) throw notFound("Randevu bulunamadı");
    if (mevcut.durum !== "aktif") throw conflict("Yalnız aktif randevular tamamlandı olarak işaretlenebilir");

    const tamamlamaNotuSifreli = dto.tamamlamaNotu
      ? await this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "tamamlama_notu_sifreli", satirId: id }, dto.tamamlamaNotu)
      : null;
    const simdi = new Date();

    await client.randevu.update({
      where: { id },
      data: { durum: "tamamlandi", tamamlayanId: user.userId, tamamlamaTarihi: simdi, tamamlamaNotuSifreli },
    });

    let takipRandevuId: string | null = null;
    if (dto.takipRandevusu) {
      const ayarlar = await this.ayarGetir(user);
      const tarih = tarihStringToDate(dto.takipRandevusu.tarih);
      const saatDk = saatDakika(saatStringToDate(dto.takipRandevusu.saat));
      await this.slotGecerliligiDogrula(client, tarih, saatDk, ayarlar.randevuSuresiDk, ayarlar);

      const sebepId = dto.takipRandevusu.sebepId ?? mevcut.sebepId;
      const sebep = sebepId ? await this.sebepDogrula(client, sebepId) : null;

      const yeniId = this.crypto.yeniSatirId();
      const [ad, soyad, telefon] = await Promise.all([
        this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: id }, mevcut.kisiAdSifreli),
        this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: id }, mevcut.kisiSoyadSifreli),
        this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: id }, mevcut.kisiTelefonSifreli),
      ]);
      const [kisiAdSifreli, kisiSoyadSifreli, kisiTelefonSifreli] = await Promise.all([
        this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: yeniId }, ad),
        this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: yeniId }, soyad),
        this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: yeniId }, telefon),
      ]);

      const takipDurum = ayarlar.onayModu === "manuel" ? ("beklemede" as const) : ("aktif" as const);
      let takip;
      try {
        takip = await client.randevu.create({
          data: {
            id: yeniId,
            tenantId,
            kisiAdSifreli,
            kisiSoyadSifreli,
            kisiTelefonSifreli,
            kisiTelefonHmac: mevcut.kisiTelefonHmac,
            randevuTarih: tarih,
            randevuSaat: saatStringToDate(dto.takipRandevusu.saat),
            randevuBitisSaat: dakikaSaat(saatDk + ayarlar.randevuSuresiDk),
            sebepId: sebep ? sebepId : null,
            sebepAd: sebep?.ad ?? mevcut.sebepAd,
            durum: takipDurum,
            kaynak: "panel",
            cakismayaIzin: false,
            aydinlatmaOnay: mevcut.aydinlatmaOnay,
            aydinlatmaOnayTarihi: mevcut.aydinlatmaOnayTarihi,
            aydinlatmaMetinId: mevcut.aydinlatmaMetinId,
            acikRizaOnay: mevcut.acikRizaOnay,
            acikRizaOnayTarihi: mevcut.acikRizaOnayTarihi,
            acikRizaMetinId: mevcut.acikRizaMetinId,
            createdBy: user.userId,
            calisanId: mevcut.calisanId,
          },
        });
      } catch (hata) {
        if (this.exclusionViolationMi(hata)) {
          throw new AppError("SLOT_DOLU", "Takip randevusu için seçilen saat dolu", undefined, 409);
        }
        throw hata;
      }

      takipRandevuId = takip.id;
      await client.randevu.update({ where: { id }, data: { takipRandevuId } });
      this.realtime.emitToTenant(tenantId, takipDurum === "beklemede" ? "randevu.randevu.beklemede" : "randevu.randevu.yeni", {
        id: takip.id,
        saat: dto.takipRandevusu.saat,
        durum: takipDurum,
      });
    }

    await this.audit.log({
      action: "randevu.randevu.tamamla",
      resourceType: "randevu",
      resourceId: id,
      newValue: { takipRandevuId },
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    this.realtime.emitToTenant(tenantId, "randevu.randevu.tamamlandi", { id });

    return { id, durum: "tamamlandi", takipRandevuId };
  }

  /** POST /randevu/:id/gelmedi — basit onay + ops. not (v1.8, no-show). */
  async randevuGelmedi(id: string, dto: GelmediRandevuDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const mevcut = await client.randevu.findFirst({ where: { id, deletedAt: null } });
    if (!mevcut) throw notFound("Randevu bulunamadı");
    if (mevcut.durum !== "aktif") throw conflict("Yalnız aktif randevular gelmedi olarak işaretlenebilir");

    const tamamlamaNotuSifreli = dto.not
      ? await this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "tamamlama_notu_sifreli", satirId: id }, dto.not)
      : null;

    await client.randevu.update({
      where: { id },
      data: { durum: "gelmedi", tamamlayanId: user.userId, tamamlamaTarihi: new Date(), tamamlamaNotuSifreli },
    });

    await this.audit.log({
      action: "randevu.randevu.gelmedi",
      resourceType: "randevu",
      resourceId: id,
      actorUserId: user.userId,
      tenantId,
      ip,
    });
    this.realtime.emitToTenant(tenantId, "randevu.randevu.gelmedi", { id });

    return { id, durum: "gelmedi" };
  }

  // ===========================================================================
  // R2 — liste / detay / talepler
  // ===========================================================================

  /** GET /randevu/liste — sayfalı, filtreli. `q` verilirse PII arama (çözülüp filtrelenir — SECURITY §13). */
  async randevuListe(user: CurrentUser, query: ListeRandevuQuery) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const where: Record<string, unknown> = { deletedAt: null };
    if (query.durum) where.durum = query.durum;
    if (query.kaynak) where.kaynak = query.kaynak;
    if (query.calisanId) where.calisanId = query.calisanId;
    if (query.etiketIds?.length) where.etiketIliskileri = { some: { etiketId: { in: query.etiketIds } } };
    if (query.baslangic || query.bitis) {
      const aralik: Record<string, Date> = {};
      if (query.baslangic) aralik.gte = tarihStringToDate(query.baslangic);
      if (query.bitis) aralik.lte = tarihStringToDate(query.bitis);
      where.randevuTarih = aralik;
    }

    const asc = query.siralama === "tarih_asc";
    const orderBy = [{ randevuTarih: asc ? ("asc" as const) : ("desc" as const) }, { randevuSaat: asc ? ("asc" as const) : ("desc" as const) }];

    if (!query.q) {
      const [toplam, satirlar] = await Promise.all([
        client.randevu.count({ where }),
        client.randevu.findMany({ where, orderBy, skip: (query.sayfa - 1) * query.adet, take: query.adet }),
      ]);
      const data = await this.satirlariOzetle(client, tenantId, satirlar);
      return { data, meta: { sayfa: query.sayfa, adet: query.adet, toplam, toplamSayfa: Math.max(1, Math.ceil(toplam / query.adet)) } };
    }

    // PII arama: DB filtreleriyle daraltılmış küme çözülüp isimle filtrelenir (düşük hacim kabul edilebilir — SECURITY.md §13).
    const adaylar = await client.randevu.findMany({ where, orderBy, take: 500 });
    const ozetler = await this.satirlariOzetle(client, tenantId, adaylar);
    const q = query.q.toLocaleLowerCase("tr-TR");
    const filtreli = ozetler.filter((r) => `${r.kisiAd} ${r.kisiSoyad}`.toLocaleLowerCase("tr-TR").includes(q));
    const toplam = filtreli.length;
    const baslangicIdx = (query.sayfa - 1) * query.adet;
    const data = filtreli.slice(baslangicIdx, baslangicIdx + query.adet);
    return { data, meta: { sayfa: query.sayfa, adet: query.adet, toplam, toplamSayfa: Math.max(1, Math.ceil(toplam / query.adet)) } };
  }

  /** GET /randevu/talepler — yalnız beklemede, en yakın tarih üstte. */
  async randevuTalepler(user: CurrentUser, query: TalepRandevuQuery) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();
    const where = { durum: "beklemede" as const, deletedAt: null };

    const [toplam, satirlar] = await Promise.all([
      client.randevu.count({ where }),
      client.randevu.findMany({
        where,
        orderBy: [{ randevuTarih: "asc" }, { randevuSaat: "asc" }],
        skip: (query.sayfa - 1) * query.adet,
        take: query.adet,
      }),
    ]);
    const data = await this.satirlariOzetle(client, tenantId, satirlar);
    return { data, meta: { sayfa: query.sayfa, adet: query.adet, toplam, toplamSayfa: Math.max(1, Math.ceil(toplam / query.adet)) } };
  }

  // ===========================================================================
  // Rapor (R5) — randevu.rapor.goruntule (PII yok; yalnız sayı/kırılım)
  // ===========================================================================

  /**
   * Varsayılan dönem: son 30 gün (Istanbul TZ), [bitis-29 .. bitis] — bitis
   * verilmezse bugün. baslangic/bitis @db.Date (UTC-gece-yarısı) sınırları;
   * lte inclusive (randevuTarih date-only olduğundan bitis günü kapsanır).
   */
  private raporAralik(baslangic?: string, bitis?: string): { gte: Date; lte: Date; baslangic: string; bitis: string } {
    const { yil, ay, gun } = istanbulSimdi();
    const bugun = new Date(Date.UTC(yil, ay - 1, gun));
    const lte = bitis ? tarihStringToDate(bitis) : bugun;
    const gteVars = new Date(lte);
    gteVars.setUTCDate(gteVars.getUTCDate() - 29);
    const gte = baslangic ? tarihStringToDate(baslangic) : gteVars;
    return { gte, lte, baslangic: dateToTarihString(gte), bitis: dateToTarihString(lte) };
  }

  /** GET /randevu/rapor/ozet — dönem KPI'ları (Toplam/Tamamlanan/Gelmeyen/İptal/No-Show %). */
  async raporOzet(_user: CurrentUser, query: RaporOzetQuery) {
    return this.raporOzetHesapla(this.prisma.forCurrentTenant(), query.baslangic, query.bitis);
  }

  /**
   * Rapor özeti çekirdeği — verilen client üzerinde çalışır (panel: forCurrentTenant;
   * n8n: forTenant(tenantId)). Böylece ALS bağlamı olmadan (n8n güvenilir sunucu
   * yüzeyi) da aynı KPI hesabı yeniden kullanılır — mantık tek yerde kalır (drift yok).
   */
  private async raporOzetHesapla(client: TenantClient, baslangicStr?: string, bitisStr?: string) {
    const { gte, lte, baslangic, bitis } = this.raporAralik(baslangicStr, bitisStr);
    const where = { deletedAt: null, randevuTarih: { gte, lte } };

    const durumGruplari = await client.randevu.groupBy({ by: ["durum"], where, _count: { _all: true } });
    const sayim = (d: string) => durumGruplari.find((g) => g.durum === d)?._count._all ?? 0;
    const tamamlanan = sayim("tamamlandi");
    const gelmedi = sayim("gelmedi");
    const iptal = sayim("iptal");
    const toplam = durumGruplari.reduce((t, g) => t + g._count._all, 0);
    // No-show oranı: gelmedi / (tamamlandi + gelmedi) — yalnız kapanan randevular üzerinden.
    const kapanan = tamamlanan + gelmedi;
    const noShowOrani = kapanan > 0 ? Math.round((gelmedi / kapanan) * 1000) / 10 : 0;

    return {
      aralik: { baslangic, bitis },
      kpi: { toplam, tamamlanan, gelmedi, iptal, noShowOrani },
    };
  }

  /**
   * GET /randevu/rapor/detay — grafik veri setleri: zaman serisi (günlük/aylık),
   * sebep dağılımı, kaynak dağılımı, çalışan performansı (yalnız cokluCalisanAcik).
   */
  async raporDetay(_user: CurrentUser, query: RaporDetayQuery) {
    const client = this.prisma.forCurrentTenant();
    const { gte, lte, baslangic, bitis } = this.raporAralik(query.baslangic, query.bitis);
    const where = { deletedAt: null, randevuTarih: { gte, lte } };

    const [gunGruplari, sebepGruplari, kaynakGruplari, calisanGruplari, ayar] = await Promise.all([
      client.randevu.groupBy({ by: ["randevuTarih"], where, _count: { _all: true } }),
      client.randevu.groupBy({ by: ["sebepAd"], where, _count: { _all: true } }),
      client.randevu.groupBy({ by: ["kaynak"], where, _count: { _all: true } }),
      client.randevu.groupBy({ by: ["calisanId"], where: { ...where, calisanId: { not: null } }, _count: { _all: true } }),
      this.ayarGetirClient(client),
    ]);

    // Zaman serisi — gunluk: her gün; aylik: YYYY-MM kovaları.
    const zamanHaritasi = new Map<string, number>();
    for (const g of gunGruplari) {
      const t = dateToTarihString(g.randevuTarih);
      const anahtar = query.gruplama === "aylik" ? t.slice(0, 7) : t;
      zamanHaritasi.set(anahtar, (zamanHaritasi.get(anahtar) ?? 0) + g._count._all);
    }
    const zamanSerisi = [...zamanHaritasi.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([etiket, sayi]) => ({ etiket, sayi }));

    const sebepDagilimi = sebepGruplari
      .map((g) => ({ etiket: g.sebepAd ?? "—", sayi: g._count._all }))
      .sort((a, b) => b.sayi - a.sayi);

    const kaynakDagilimi = kaynakGruplari.map((g) => ({ etiket: g.kaynak, sayi: g._count._all }));

    // Çalışan performansı — yalnız çoklu çalışan açıkken anlamlı; adları çöz (PII değil).
    let calisanPerformansi: { etiket: string; sayi: number }[] = [];
    if (ayar.cokluCalisanAcik && calisanGruplari.length) {
      const idler = calisanGruplari.map((g) => g.calisanId).filter((x): x is string => Boolean(x));
      const calisanlar = await client.randevuCalisan.findMany({ where: { id: { in: idler } } });
      const adHaritasi = new Map(calisanlar.map((c) => [c.id, c.ad]));
      calisanPerformansi = calisanGruplari
        .map((g) => ({ etiket: g.calisanId ? (adHaritasi.get(g.calisanId) ?? "—") : "—", sayi: g._count._all }))
        .sort((a, b) => b.sayi - a.sayi);
    }

    return {
      aralik: { baslangic, bitis },
      gruplama: query.gruplama,
      zamanSerisi,
      sebepDagilimi,
      kaynakDagilimi,
      calisanPerformansi,
    };
  }

  /** GET /randevu/:id — detay (tam telefon çözülür + CRM geçmişi + KVKK + tamamlama). */
  async randevuDetay(id: string, user: CurrentUser) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const r = await client.randevu.findFirst({ where: { id, deletedAt: null } });
    if (!r) throw notFound("Randevu bulunamadı");

    const [kisiAd, kisiSoyad, telefon, digerSebep, not, tamamlamaNotu] = await Promise.all([
      this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: r.id }, r.kisiAdSifreli),
      this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: r.id }, r.kisiSoyadSifreli),
      this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: r.id }, r.kisiTelefonSifreli),
      r.digerSebepSifreli
        ? this.crypto.coz(tenantId, { tablo: "randevu", kolon: "diger_sebep_sifreli", satirId: r.id }, r.digerSebepSifreli)
        : Promise.resolve(null),
      r.notSifreli ? this.crypto.coz(tenantId, { tablo: "randevu", kolon: "not_sifreli", satirId: r.id }, r.notSifreli) : Promise.resolve(null),
      r.tamamlamaNotuSifreli
        ? this.crypto.coz(tenantId, { tablo: "randevu", kolon: "tamamlama_notu_sifreli", satirId: r.id }, r.tamamlamaNotuSifreli)
        : Promise.resolve(null),
    ]);

    const olusturanFn = await this.olusturanHaritasi(client, [r.createdBy]);
    const [calisan, iptalEdenKullanici, tamamlayanKullanici, etiketIliskileri, gecmisRandevular] = await Promise.all([
      r.calisanId ? client.randevuCalisan.findUnique({ where: { id: r.calisanId } }) : Promise.resolve(null),
      r.iptalEden ? client.user.findUnique({ where: { id: r.iptalEden }, select: { ad: true } }) : Promise.resolve(null),
      r.tamamlayanId ? client.user.findUnique({ where: { id: r.tamamlayanId }, select: { ad: true } }) : Promise.resolve(null),
      client.randevuEtiketIliskisi.findMany({ where: { randevuId: r.id }, include: { etiket: true } }),
      this.crmGecmisi(client, r.kisiTelefonHmac, r.id),
    ]);

    return {
      id: r.id,
      tarih: dateToTarihString(r.randevuTarih),
      saat: dateToSaatString(r.randevuSaat),
      bitisSaat: dateToSaatString(r.randevuBitisSaat),
      kisiAd,
      kisiSoyad,
      telefon,
      sebepId: r.sebepId,
      sebep: r.sebepAd,
      digerSebep,
      kaynak: r.kaynak,
      olusturan: olusturanFn(r.createdBy, r.kaynak),
      createdAt: r.createdAt,
      durum: r.durum,
      calisanId: r.calisanId,
      calisan: calisan?.ad ?? null,
      not,
      etiketler: etiketIliskileri.map((il) => ({ id: il.etiket.id, ad: il.etiket.ad, renk: il.etiket.renk })),
      iptalEden: iptalEdenKullanici?.ad ?? null,
      iptalTarihi: r.iptalTarihi,
      tamamlama:
        r.durum === "tamamlandi" || r.durum === "gelmedi"
          ? {
              tamamlayan: tamamlayanKullanici?.ad ?? null,
              tarih: r.tamamlamaTarihi,
              not: tamamlamaNotu,
              takipRandevuId: r.takipRandevuId,
            }
          : null,
      kvkk: {
        aydinlatma: { onay: r.aydinlatmaOnay, tarih: r.aydinlatmaOnayTarihi, metinId: r.aydinlatmaMetinId },
        acikRiza: { onay: r.acikRizaOnay, tarih: r.acikRizaOnayTarihi, metinId: r.acikRizaMetinId },
      },
      gecmisRandevular,
    };
  }

  // ===========================================================================
  // R2 — KVKK metni (TEMEL mekanik; sürüm geçmişi ucu/platform ekranı R3'te — bkz. dosya başı)
  // ===========================================================================

  /**
   * Bir (tur, dilKodu) için yayında metni döner — firma önce, yoksa platform
   * varsayılanı (`prisma.admin`, bypass audit'li). `kvkkGetir` (panel) ve public
   * `publicKvkkMetin` (R4) ORTAK çekirdeği — davranış bire bir korunur.
   */
  private async kvkkYayindaTekMetin(
    client: TenantClient,
    tenantId: string,
    dilKodu: string,
    tur: "aydinlatma" | "acik_riza",
    actorUserId: string | null,
  ): Promise<Record<string, unknown> | null> {
    const firma = await client.randevuKvkkMetin.findFirst({ where: { tur, dilKodu, yayinda: true } });
    if (firma) {
      return { id: firma.id, versiyonNo: firma.versiyonNo, hash: firma.icerikHash, kaynak: "firma", dilKodu: firma.dilKodu, icerik: firma.icerik };
    }

    const platform = await this.prisma.admin.randevuKvkkMetin.findFirst({ where: { tur, dilKodu, yayinda: true, tenantId: null } });
    if (!platform) return null;

    await this.audit.log({
      action: "core.randevu.kvkk_bypass_okuma",
      resourceType: "randevu_kvkk_metin",
      resourceId: platform.id,
      actorUserId,
      tenantId,
      isRlsBypass: true,
    });
    return { id: platform.id, versiyonNo: platform.versiyonNo, hash: platform.icerikHash, kaynak: "platform", dilKodu: platform.dilKodu, icerik: platform.icerik };
  }

  /** GET /randevu/ayarlar/kvkk?dil= — her iki türün yayında metni + geçmiş özet listesi. */
  async kvkkGetir(user: CurrentUser, dil?: string) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();
    const dilKodu = dil ?? (await this.ayarGetir(user)).varsayilanDil;

    const turler = [
      { tur: "aydinlatma" as const, anahtar: "aydinlatma" },
      { tur: "acik_riza" as const, anahtar: "acikRiza" },
    ];

    const sonuc: Record<string, unknown> = {};
    for (const { tur, anahtar } of turler) {
      const yayinda = await this.kvkkYayindaTekMetin(client, tenantId, dilKodu, tur, user.userId);

      const gecmis = await client.randevuKvkkMetin.findMany({
        where: { tur, dilKodu, yayinda: false },
        orderBy: { versiyonNo: "desc" },
        select: { id: true, versiyonNo: true, icerikHash: true, dilKodu: true, createdAt: true },
      });

      sonuc[anahtar] = {
        yayinda,
        gecmis: gecmis.map((g) => ({ id: g.id, versiyonNo: g.versiyonNo, hash: g.icerikHash, dilKodu: g.dilKodu, tarih: g.createdAt })),
      };
    }
    return sonuc;
  }

  /** POST /randevu/ayarlar/kvkk — yeni değişmez sürüm yayınlar; eskisi yayinda=false olur. */
  async kvkkYayinla(dto: CreateKvkkMetinDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const sonVersiyon = await client.randevuKvkkMetin.findFirst({
      where: { tur: dto.tur, dilKodu: dto.dilKodu },
      orderBy: { versiyonNo: "desc" },
    });
    const versiyonNo = (sonVersiyon?.versiyonNo ?? 0) + 1;
    const icerikHash = createHash("sha256").update(dto.icerik, "utf8").digest("hex");

    const metin = await client.$transaction(async (tx) => {
      await tx.randevuKvkkMetin.updateMany({
        where: { tur: dto.tur, dilKodu: dto.dilKodu, yayinda: true },
        data: { yayinda: false },
      });
      return tx.randevuKvkkMetin.create({
        data: {
          tenantId,
          tur: dto.tur,
          versiyonNo,
          icerik: dto.icerik,
          icerikHash,
          yayinda: true,
          dilKodu: dto.dilKodu,
          createdBy: user.userId,
        },
      });
    });

    await this.audit.log({
      action: "randevu.kvkk_metin.yayinla",
      resourceType: "randevu_kvkk_metin",
      resourceId: metin.id,
      newValue: { tur: dto.tur, versiyonNo, dilKodu: dto.dilKodu },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { id: metin.id, tur: metin.tur, versiyonNo: metin.versiyonNo, dilKodu: metin.dilKodu };
  }

  // ===========================================================================
  // R3 — Platform varsayılan KVKK metni (super_admin, `tenant_id NULL`, prisma.admin).
  // Firma kendi metnini yayınlayana kadar servis edilen geçici köprü (PRD Not #5/§6b).
  // ===========================================================================

  /** GET /admin/randevu/kvkk-varsayilan?dil= — platform (tenantId NULL) yayında metni + geçmiş. */
  async kvkkVarsayilanGetir(dil?: string) {
    const dilKodu = dil ?? "tr";
    const turler = [
      { tur: "aydinlatma" as const, anahtar: "aydinlatma" },
      { tur: "acik_riza" as const, anahtar: "acikRiza" },
    ];

    const sonuc: Record<string, unknown> = {};
    for (const { tur, anahtar } of turler) {
      const yayinda = await this.prisma.admin.randevuKvkkMetin.findFirst({
        where: { tur, dilKodu, yayinda: true, tenantId: null },
      });
      const gecmis = await this.prisma.admin.randevuKvkkMetin.findMany({
        where: { tur, dilKodu, yayinda: false, tenantId: null },
        orderBy: { versiyonNo: "desc" },
        select: { id: true, versiyonNo: true, icerikHash: true, dilKodu: true, createdAt: true },
      });

      sonuc[anahtar] = {
        yayinda: yayinda
          ? { id: yayinda.id, versiyonNo: yayinda.versiyonNo, hash: yayinda.icerikHash, dilKodu: yayinda.dilKodu, icerik: yayinda.icerik }
          : null,
        gecmis: gecmis.map((g) => ({ id: g.id, versiyonNo: g.versiyonNo, hash: g.icerikHash, dilKodu: g.dilKodu, tarih: g.createdAt })),
      };
    }
    return sonuc;
  }

  /** POST /admin/randevu/kvkk-varsayilan — yeni değişmez platform sürümü yayınlar. */
  async kvkkVarsayilanYayinla(dto: CreateKvkkMetinDto, user: CurrentUser, ip: string | null) {
    const sonVersiyon = await this.prisma.admin.randevuKvkkMetin.findFirst({
      where: { tenantId: null, tur: dto.tur, dilKodu: dto.dilKodu },
      orderBy: { versiyonNo: "desc" },
    });
    const versiyonNo = (sonVersiyon?.versiyonNo ?? 0) + 1;
    const icerikHash = createHash("sha256").update(dto.icerik, "utf8").digest("hex");

    const metin = await this.prisma.admin.$transaction(async (tx) => {
      await tx.randevuKvkkMetin.updateMany({
        where: { tenantId: null, tur: dto.tur, dilKodu: dto.dilKodu, yayinda: true },
        data: { yayinda: false },
      });
      return tx.randevuKvkkMetin.create({
        data: {
          tenantId: null,
          tur: dto.tur,
          versiyonNo,
          icerik: dto.icerik,
          icerikHash,
          yayinda: true,
          dilKodu: dto.dilKodu,
          createdBy: user.userId,
        },
      });
    });

    await this.audit.log({
      action: "randevu.kvkk_varsayilan.yayinla",
      resourceType: "randevu_kvkk_metin",
      resourceId: metin.id,
      newValue: { tur: dto.tur, versiyonNo, dilKodu: dto.dilKodu },
      actorUserId: user.userId,
      tenantId: null,
      isRlsBypass: true,
    });

    return { id: metin.id, tur: metin.tur, versiyonNo: metin.versiyonNo, dilKodu: metin.dilKodu };
  }

  // ===========================================================================
  // R4 — Public API (tenantId + forTenant(); ALS/CurrentUser yok — bkz. dosya
  // başı R4 notu). PII taşımayan salt-okunur uçlar + randevu oluşturma.
  // ===========================================================================

  /**
   * Public müsaitlik hesaplayıcısı — panelin `gun()` metodundan BAĞIMSIZ (o PII
   * decrypt'e bağımlı ve panel geçmiş-tarih toleransı taşır); burada yalnız boş
   * saat listesi döner (PII yok), geçmiş tarih tamamen elenir (public'te tolerans
   * yok — PRD "Public API: geçmiş gün VE geçmiş saat → 422 kesin red").
   */
  private async gunSaatleriniHesapla(
    client: TenantClient,
    tarih: Date,
    tarihStr: string,
    ayarlar: Awaited<ReturnType<RandevuService["ayarGetirClient"]>>,
  ): Promise<string[]> {
    const { yil, ay, gun, saatDk: simdiDk } = istanbulSimdi();
    const bugunTarihStr = `${yil}-${String(ay).padStart(2, "0")}-${String(gun).padStart(2, "0")}`;
    if (tarihStr < bugunTarihStr) return [];

    const tatil = await client.randevuTatil.findFirst({ where: { tarih } });
    if (tatil) return [];

    const calismaSaatleri = await client.randevuCalismaSaati.findMany({
      where: { gun: haftaGunu(tarih) },
      orderBy: { baslangic: "asc" },
    });
    const doluRandevular = await client.randevu.findMany({
      where: { randevuTarih: tarih, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
      select: { randevuSaat: true, randevuBitisSaat: true },
    });

    const bugunMu = tarihStr === bugunTarihStr;
    const simdiAn = new Date();

    const saatler: string[] = [];
    for (const s of calismaSaatleri) {
      const baslangicDk = saatDakika(s.baslangic);
      const bitisDk = saatDakika(s.bitis);
      for (let slotDk = baslangicDk; slotDk + ayarlar.randevuSuresiDk <= bitisDk; slotDk += ayarlar.randevuSuresiDk) {
        const slotBitisDk = slotDk + ayarlar.randevuSuresiDk;
        if (bugunMu && slotDk < simdiDk) continue;

        const slotAni = istanbulAni(tarih, slotDk);
        const minimumAn = new Date(simdiAn.getTime() + ayarlar.randevuOncedenAlmaDk * 60_000);
        if (slotAni < minimumAn) continue;

        const dolu = doluRandevular.some((r) =>
          aralikCakisiyorMu(slotDk, slotBitisDk, saatDakika(r.randevuSaat), saatDakika(r.randevuBitisSaat)),
        );
        if (!dolu) saatler.push(dateToSaatString(dakikaSaat(slotDk)));
      }
    }
    return saatler;
  }

  /** GET /public/randevu/musait-saatler?tarih= — PII'siz boş saat listesi. */
  async publicMusaitSaatler(tenantId: string, tarihStr: string): Promise<{ tarih: string; saatler: string[] }> {
    const client = this.prisma.forTenant(tenantId);
    const ayarlar = await this.ayarGetirClient(client);
    const tarih = tarihStringToDate(tarihStr);
    const saatler = await this.gunSaatleriniHesapla(client, tarih, tarihStr, ayarlar);
    return { tarih: tarihStr, saatler };
  }

  /** GET /public/randevu/musait-gunler — gelecek 30 gün, en az bir boş dilimi olanlar. */
  async publicMusaitGunler(tenantId: string): Promise<{ gunler: string[] }> {
    const client = this.prisma.forTenant(tenantId);
    const ayarlar = await this.ayarGetirClient(client);
    const { yil, ay, gun } = istanbulSimdi();
    const bugun = new Date(Date.UTC(yil, ay - 1, gun));

    const gunler: string[] = [];
    for (let i = 0; i < 30; i++) {
      const aday = new Date(bugun);
      aday.setUTCDate(aday.getUTCDate() + i);
      const adayStr = dateToTarihString(aday);
      const saatler = await this.gunSaatleriniHesapla(client, aday, adayStr, ayarlar);
      if (saatler.length > 0) gunler.push(adayStr);
    }
    return { gunler };
  }

  /** GET /public/randevu/sebepler?dil= — aktif sebepler, çevrilmiş ad + ozelNitelikli. */
  async publicSebepler(tenantId: string, dil?: string) {
    const client = this.prisma.forTenant(tenantId);
    const ayarlar = await this.ayarGetirClient(client);
    const dilKodu = dil ?? ayarlar.varsayilanDil;

    const sebepler = await client.randevuSebep.findMany({
      where: { deletedAt: null, aktif: true },
      orderBy: [{ sira: "asc" }, { ad: "asc" }],
    });
    const ceviriler = sebepler.length
      ? await client.randevuSebepCeviri.findMany({ where: { sebepId: { in: sebepler.map((s) => s.id) }, dilKodu } })
      : [];
    const ceviriHaritasi = new Map(ceviriler.map((c) => [c.sebepId, c.ad]));

    return sebepler.map((s) => ({ id: s.id, ad: ceviriHaritasi.get(s.id) ?? s.ad, ozelNitelikli: s.ozelNitelikli }));
  }

  /** GET /public/randevu/calisanlar — `cokluCalisanAcik=false` ise boş dizi. */
  async publicCalisanlar(tenantId: string) {
    const client = this.prisma.forTenant(tenantId);
    const ayarlar = await this.ayarGetirClient(client);
    if (!ayarlar.cokluCalisanAcik) return [];

    const calisanlar = await client.randevuCalisan.findMany({
      where: { deletedAt: null, aktif: true },
      orderBy: [{ sira: "asc" }, { ad: "asc" }],
    });
    return calisanlar.map((c) => ({ id: c.id, ad: c.ad }));
  }

  /** GET /public/randevu/diller — firma aktif dilleri (kod+ad). */
  async publicDiller(tenantId: string) {
    const client = this.prisma.forTenant(tenantId);
    const diller = await client.randevuDil.findMany({
      where: { aktif: true },
      orderBy: [{ varsayilan: "desc" }, { dilKodu: "asc" }],
    });
    return diller.map((d) => ({ dilKodu: d.dilKodu, ad: d.ad, varsayilan: d.varsayilan }));
  }

  /** GET /public/randevu/kvkk-metin?dil= — firma vs platform fallback (panelle aynı çekirdek). */
  async publicKvkkMetin(tenantId: string, dil?: string) {
    const client = this.prisma.forTenant(tenantId);
    const ayarlar = await this.ayarGetirClient(client);
    const dilKodu = dil ?? ayarlar.varsayilanDil;

    const [aydinlatma, acikRiza] = await Promise.all([
      this.kvkkYayindaTekMetin(client, tenantId, dilKodu, "aydinlatma", null),
      this.kvkkYayindaTekMetin(client, tenantId, dilKodu, "acik_riza", null),
    ]);
    return { aydinlatma, acikRiza };
  }

  /**
   * Telefon spam penceresi (PRD §Auth zinciri #5, v1.9) — `spam_penceresi_gun` içinde
   * (oluşturma zamanına göre) aktif/beklemede kayıt varsa 422. İptal/reddedilen SAYILMAZ
   * (durum filtresi zaten dışarıda bırakır). `0` = kapalı.
   */
  private async telefonSpamKontrol(
    client: TenantClient,
    telefonHmac: string,
    ayarlar: Awaited<ReturnType<RandevuService["ayarGetirClient"]>>,
  ): Promise<void> {
    if (!ayarlar.spamPenceresiGun || ayarlar.spamPenceresiGun <= 0) return;

    const esikTarihi = new Date(Date.now() - ayarlar.spamPenceresiGun * 24 * 60 * 60 * 1000);
    const mevcut = await client.randevu.findFirst({
      where: {
        kisiTelefonHmac: telefonHmac,
        durum: { in: ["beklemede", "aktif"] },
        createdAt: { gte: esikTarihi },
        deletedAt: null,
      },
    });
    if (mevcut) {
      throw new AppError(
        "TELEFON_SPAM",
        "Bu telefon numarasıyla yakın zamanda bir randevu talebi zaten var",
        undefined,
        422,
      );
    }
  }

  /**
   * POST /public/randevu — Turnstile + Idempotency + Origin + IP rate-limit auth
   * zinciri controller/guard katmanında uygulanır (PRD §Auth zinciri sırası); burada
   * yalnız iş kuralları: KVKK, slot geçerlilik (geçmiş KESİN RED — panelin aksine),
   * telefon spam, EXCLUDE çakışma, `kaynak='api'`+`createdBy=NULL`, teyit kodu.
   */
  async publicRandevuOlustur(
    tenantId: string,
    dto: CreatePublicRandevuDto,
    ip: string | null,
    kaynak: "api" | "n8n" = "api",
  ) {
    const client = this.prisma.forTenant(tenantId);

    const telefonE164 = telefonNormalizeEt(dto.telefon);
    if (!telefonE164) {
      throw new AppError(
        "TELEFON_FORMAT",
        "Geçersiz telefon numarası. Lütfen +90 ile başlayan 10 haneli numaranızı girin.",
        undefined,
        422,
      );
    }

    const sebep = await this.sebepDogrula(client, dto.sebepId ?? null);
    if (dto.sebepId && !sebep) throw validation({ sebepId: "Sebep bulunamadı" }, "Geçersiz sebep");
    if (!dto.sebepId && !dto.digerSebep) {
      throw validation({ sebep: "Sebep seçilmeli veya 'diğer' açıklaması girilmeli" }, "Randevu sebebi eksik");
    }
    if (dto.calisanId) await this.calisanDogrula(client, dto.calisanId);
    await this.etiketleriDogrula(client, dto.etiketIdler ?? []);

    await this.aydinlatmaKvkkDogrula(client, tenantId, null, dto.aydinlatmaOnay, dto.aydinlatmaMetinId);
    const ozelNitelikli = sebep?.ozelNitelikli ?? false;
    await this.acikRizaKvkkDogrula(client, tenantId, null, ozelNitelikli, dto.acikRizaOnay, dto.acikRizaMetinId);

    const ayarlar = await this.ayarGetirClient(client);
    const tarih = tarihStringToDate(dto.tarih);
    const saatDk = saatDakika(saatStringToDate(dto.saat));

    // Public: geçmiş tarih/saat KESİN RED (422) — panelin "uyarı" toleransı yok (PRD).
    const { yil, ay, gun, saatDk: simdiDk } = istanbulSimdi();
    const bugunTarihStr = `${yil}-${String(ay).padStart(2, "0")}-${String(gun).padStart(2, "0")}`;
    if (dto.tarih < bugunTarihStr || (dto.tarih === bugunTarihStr && saatDk < simdiDk)) {
      throw new AppError("SLOT_GECERSIZ", "Geçmiş tarih/saate randevu alınamaz", undefined, 422);
    }
    await this.slotGecerliligiDogrula(client, tarih, saatDk, ayarlar.randevuSuresiDk, ayarlar);

    const telefonHmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", telefonE164);
    await this.telefonSpamKontrol(client, telefonHmac, ayarlar);

    const id = this.crypto.yeniSatirId();
    const simdi = new Date();
    const teyitKodu = randomBytes(16).toString("hex"); // ≥128-bit (PRD KK#5)
    const [kisiAdSifreli, kisiSoyadSifreli, kisiTelefonSifreli, digerSebepSifreli, notSifreli] = await Promise.all([
      this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: id }, dto.ad),
      this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: id }, dto.soyad),
      this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: id }, telefonE164),
      dto.digerSebep
        ? this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "diger_sebep_sifreli", satirId: id }, dto.digerSebep)
        : Promise.resolve(null),
      dto.not
        ? this.crypto.sifrele(tenantId, { tablo: "randevu", kolon: "not_sifreli", satirId: id }, dto.not)
        : Promise.resolve(null),
    ]);

    const durum = ayarlar.onayModu === "manuel" ? ("beklemede" as const) : ("aktif" as const);

    let randevu;
    try {
      randevu = await client.randevu.create({
        data: {
          id,
          tenantId,
          kisiAdSifreli,
          kisiSoyadSifreli,
          kisiTelefonSifreli,
          kisiTelefonHmac: telefonHmac,
          randevuTarih: tarih,
          randevuSaat: saatStringToDate(dto.saat),
          randevuBitisSaat: dakikaSaat(saatDk + ayarlar.randevuSuresiDk),
          sebepId: dto.sebepId ?? null,
          sebepAd: sebep?.ad ?? null,
          digerSebepSifreli,
          durum,
          kaynak,
          cakismayaIzin: false,
          teyitKodu,
          aydinlatmaOnay: true,
          aydinlatmaOnayTarihi: simdi,
          aydinlatmaMetinId: dto.aydinlatmaMetinId,
          acikRizaOnay: ozelNitelikli ? true : null,
          acikRizaOnayTarihi: ozelNitelikli ? simdi : null,
          acikRizaMetinId: ozelNitelikli ? (dto.acikRizaMetinId ?? null) : null,
          createdBy: null,
          calisanId: dto.calisanId ?? null,
          notSifreli,
        },
      });
    } catch (hata) {
      if (this.exclusionViolationMi(hata)) {
        throw new AppError("SLOT_DOLU", "Bu saat aralığında zaten aktif/beklemede bir randevu var", undefined, 409);
      }
      throw hata;
    }

    if (dto.etiketIdler?.length) {
      await client.randevuEtiketIliskisi.createMany({
        data: dto.etiketIdler.map((etiketId) => ({ tenantId, randevuId: randevu.id, etiketId })),
      });
    }

    await this.audit.log({
      action: "randevu.randevu.olustur",
      resourceType: "randevu",
      resourceId: randevu.id,
      newValue: { tarih: dto.tarih, saat: dto.saat, durum, kaynak },
      actorUserId: null,
      tenantId,
      ip,
    });

    this.realtime.emitToTenant(tenantId, durum === "beklemede" ? "randevu.randevu.beklemede" : "randevu.randevu.yeni", {
      id: randevu.id,
      saat: dto.saat,
      durum,
    });

    return { id: randevu.id, durum, teyitKodu };
  }

  // ===========================================================================
  // R4 — Super admin: public API key yaşam döngüsü (`prisma.admin`; tenant panelinde
  // eşdeğeri YOK — PRD Not #9). Ham key yalnız üretim/yenilemede bir kez döner.
  // ===========================================================================

  private apiKeyMaskele(hamKey: string): string {
    return `${hamKey.slice(0, 6)}…${hamKey.slice(-4)}`;
  }

  /**
   * Durum (aktif/yok + origin listesi) — `RandevuApiProvider.durum()` aracılığıyla
   * `GET /firmalar/:id/moduller/randevu/api` (§1.19) tarafından çağrılır.
   */
  async apiKeyDurumGetir(tenantId: string) {
    const kayit = await this.prisma.admin.randevuApiKey.findUnique({ where: { tenantId } });
    if (!kayit) return { durum: "yok" as const };
    return {
      durum: kayit.aktif ? ("aktif" as const) : ("iptal" as const),
      izinliOriginler: kayit.izinliOriginler,
      createdAt: kayit.createdAt,
      revokedAt: kayit.revokedAt,
    };
  }

  /**
   * POST .../api-key/uret — ham key BİR KEZ döner; DB'de yalnız hash.
   *
   * Not: `actor` parametresi bilinçli olarak tam `CurrentUser` DEĞİL, yalnız
   * `userId` içerir — bu metotlar artık yalnız `RandevuApiProvider`
   * (`ModulApiProvider` sözleşmesi, MODULE-STANDARD §1.19) üzerinden, core'un
   * jenerik `/firmalar/:id/moduller/:mid/api/*` uçlarından çağrılır; bespoke
   * `/admin/randevu/api-key/*` uçları kaldırıldı (konsolidasyon).
   */
  async apiKeyUret(tenantId: string, actor: Pick<CurrentUser, "userId">, ip: string | null) {
    await this.publicApiEntitlementDogrula(tenantId);

    const mevcut = await this.prisma.admin.randevuApiKey.findUnique({ where: { tenantId } });
    if (mevcut && mevcut.aktif) {
      throw conflict("Bu firma için zaten aktif bir API key var — yenile kullanın");
    }

    const hamKey = `rk_${randomBytes(24).toString("hex")}`;
    const apiKeyHash = createHash("sha256").update(hamKey, "utf8").digest("hex");

    const kayit = mevcut
      ? await this.prisma.admin.randevuApiKey.update({
          where: { tenantId },
          data: { apiKeyHash, aktif: true, revokedAt: null, createdBy: actor.userId },
        })
      : await this.prisma.admin.randevuApiKey.create({
          data: { tenantId, apiKeyHash, createdBy: actor.userId },
        });

    // Eski (iptal edilmiş) anahtarın çözümlemesi önbellekte kalmasın.
    await this.apiKeyOnbellegiDusur(mevcut?.apiKeyHash);

    await this.audit.log({
      action: "randevu.api_key.uret",
      resourceType: "randevu_api_key",
      resourceId: kayit.id,
      newValue: { maskeli: this.apiKeyMaskele(hamKey) },
      actorUserId: actor.userId,
      tenantId: null,
      isRlsBypass: true,
      ip,
    });

    return { apiKey: hamKey };
  }

  /** POST .../api-key/yenile — eskiyi iptal eder + yeni key üretir. */
  async apiKeyYenile(tenantId: string, actor: Pick<CurrentUser, "userId">, ip: string | null) {
    const mevcut = await this.prisma.admin.randevuApiKey.findUnique({ where: { tenantId } });
    if (!mevcut) throw notFound("Bu firma için API key bulunamadı");

    const hamKey = `rk_${randomBytes(24).toString("hex")}`;
    const apiKeyHash = createHash("sha256").update(hamKey, "utf8").digest("hex");

    const kayit = await this.prisma.admin.randevuApiKey.update({
      where: { tenantId },
      data: { apiKeyHash, aktif: true, revokedAt: null, createdBy: actor.userId },
    });

    // Eski anahtar bu andan itibaren geçersiz — önbellekten hemen düşer.
    await this.apiKeyOnbellegiDusur(mevcut.apiKeyHash);

    await this.audit.log({
      action: "randevu.api_key.yenile",
      resourceType: "randevu_api_key",
      resourceId: kayit.id,
      newValue: { maskeli: this.apiKeyMaskele(hamKey) },
      actorUserId: actor.userId,
      tenantId: null,
      isRlsBypass: true,
      ip,
    });

    return { apiKey: hamKey };
  }

  /** DELETE .../api-key?tenantId= — iptal eder (sonraki istek anında 401). */
  async apiKeyIptal(tenantId: string, actor: Pick<CurrentUser, "userId">, ip: string | null) {
    const mevcut = await this.prisma.admin.randevuApiKey.findUnique({ where: { tenantId } });
    if (!mevcut) throw notFound("Bu firma için API key bulunamadı");

    const kayit = await this.prisma.admin.randevuApiKey.update({
      where: { tenantId },
      data: { aktif: false, revokedAt: new Date() },
    });

    // KK#6 — "iptal edilen key sonraki istekte 401": önbellek TTL'i beklenmez.
    await this.apiKeyOnbellegiDusur(mevcut.apiKeyHash);

    await this.audit.log({
      action: "randevu.api_key.iptal",
      resourceType: "randevu_api_key",
      resourceId: kayit.id,
      actorUserId: actor.userId,
      tenantId: null,
      isRlsBypass: true,
      ip,
    });

    return { iptal: true };
  }

  /** PUT .../api-key/originler — izinli origin listesini değiştirir. */
  async apiKeyOriginlerGuncelle(
    tenantId: string,
    izinliOriginler: string[],
    actor: Pick<CurrentUser, "userId">,
    ip: string | null,
  ) {
    const mevcut = await this.prisma.admin.randevuApiKey.findUnique({ where: { tenantId } });
    if (!mevcut) throw notFound("Bu firma için API key bulunamadı");

    const kayit = await this.prisma.admin.randevuApiKey.update({
      where: { tenantId },
      data: { izinliOriginler },
    });

    // Origin listesi çözümleme önbelleğinde taşınır — bayat kalmasın.
    await this.apiKeyOnbellegiDusur(mevcut.apiKeyHash);

    await this.audit.log({
      action: "randevu.api_key.originler_guncelle",
      resourceType: "randevu_api_key",
      resourceId: kayit.id,
      newValue: { izinliOriginler },
      actorUserId: actor.userId,
      tenantId: null,
      isRlsBypass: true,
      ip,
    });

    return kayit;
  }

  // ===========================================================================
  // n8n/otomasyon API key yaşam döngüsü (prd-randevu-n8n.md §4.2, N1).
  // `randevu_api_key` (public) yaşam döngüsünün ikizi — tek fark: `nk_` öneki,
  // `randevu.n8n_api.*` entitlement, ayrı önbellek namespace'i. Yalnız süper admin
  // (`prisma.admin`) — §1.19 jenerik `RandevuApiProvider` üzerinden çağrılır.
  // ===========================================================================

  private async n8nKeyOnbellegiDusur(apiKeyHash: string | null | undefined): Promise<void> {
    if (!apiKeyHash) return;
    await this.publicRedis?.n8nKeyCozumSil(apiKeyHash);
  }

  async n8nKeyDurumGetir(tenantId: string) {
    const kayit = await this.prisma.admin.randevuN8nKey.findUnique({ where: { tenantId } });
    if (!kayit) return { durum: "yok" as const };
    return {
      durum: kayit.aktif ? ("aktif" as const) : ("iptal" as const),
      createdAt: kayit.createdAt,
      revokedAt: kayit.revokedAt,
    };
  }

  /** POST .../api/n8n/uret — ham key (`nk_…`) BİR KEZ döner; DB'de yalnız hash. */
  async n8nKeyUret(tenantId: string, actor: Pick<CurrentUser, "userId">, ip: string | null) {
    await this.n8nApiEntitlementDogrula(tenantId);

    const mevcut = await this.prisma.admin.randevuN8nKey.findUnique({ where: { tenantId } });
    if (mevcut && mevcut.aktif) {
      throw conflict("Bu firma için zaten aktif bir n8n key var — yenile kullanın");
    }

    const hamKey = `nk_${randomBytes(24).toString("hex")}`;
    const apiKeyHash = createHash("sha256").update(hamKey, "utf8").digest("hex");

    const kayit = mevcut
      ? await this.prisma.admin.randevuN8nKey.update({
          where: { tenantId },
          data: { apiKeyHash, aktif: true, revokedAt: null, createdBy: actor.userId },
        })
      : await this.prisma.admin.randevuN8nKey.create({
          data: { tenantId, apiKeyHash, createdBy: actor.userId },
        });

    await this.n8nKeyOnbellegiDusur(mevcut?.apiKeyHash);

    await this.audit.log({
      action: "randevu.n8n_key.uret",
      resourceType: "randevu_n8n_key",
      resourceId: kayit.id,
      newValue: { maskeli: this.apiKeyMaskele(hamKey) },
      actorUserId: actor.userId,
      tenantId: null,
      isRlsBypass: true,
      ip,
    });

    return { apiKey: hamKey };
  }

  /** POST .../api/n8n/yenile — eskiyi iptal + yeni key. */
  async n8nKeyYenile(tenantId: string, actor: Pick<CurrentUser, "userId">, ip: string | null) {
    const mevcut = await this.prisma.admin.randevuN8nKey.findUnique({ where: { tenantId } });
    if (!mevcut) throw notFound("Bu firma için n8n key bulunamadı");

    const hamKey = `nk_${randomBytes(24).toString("hex")}`;
    const apiKeyHash = createHash("sha256").update(hamKey, "utf8").digest("hex");

    const kayit = await this.prisma.admin.randevuN8nKey.update({
      where: { tenantId },
      data: { apiKeyHash, aktif: true, revokedAt: null, createdBy: actor.userId },
    });

    await this.n8nKeyOnbellegiDusur(mevcut.apiKeyHash);

    await this.audit.log({
      action: "randevu.n8n_key.yenile",
      resourceType: "randevu_n8n_key",
      resourceId: kayit.id,
      newValue: { maskeli: this.apiKeyMaskele(hamKey) },
      actorUserId: actor.userId,
      tenantId: null,
      isRlsBypass: true,
      ip,
    });

    return { apiKey: hamKey };
  }

  /** DELETE .../api/n8n — iptal (sonraki istek anında 401). */
  async n8nKeyIptal(tenantId: string, actor: Pick<CurrentUser, "userId">, ip: string | null) {
    const mevcut = await this.prisma.admin.randevuN8nKey.findUnique({ where: { tenantId } });
    if (!mevcut) throw notFound("Bu firma için n8n key bulunamadı");

    const kayit = await this.prisma.admin.randevuN8nKey.update({
      where: { tenantId },
      data: { aktif: false, revokedAt: new Date() },
    });

    await this.n8nKeyOnbellegiDusur(mevcut.apiKeyHash);

    await this.audit.log({
      action: "randevu.n8n_key.iptal",
      resourceType: "randevu_n8n_key",
      resourceId: kayit.id,
      actorUserId: actor.userId,
      tenantId: null,
      isRlsBypass: true,
      ip,
    });

    return { iptal: true };
  }

  /** `randevu.n8n_api.*` kapalı firmada n8n key üretilemez (KK-N0 / KK#8 ikizi). */
  private async n8nApiEntitlementDogrula(tenantId: string): Promise<void> {
    const entitlements = await this.prisma.forTenant(tenantId).entitlement.findMany({
      select: { capabilityKey: true },
    });
    const aktif = anyMatch(
      entitlements.map((e) => e.capabilityKey),
      "randevu.n8n_api.kullan",
    );
    if (!aktif) {
      throw validation({ tenantId: "n8n API bu firmada aktif değil (randevu.n8n_api.*)" }, "n8n API kapalı");
    }
  }

  // ===========================================================================
  // Ayarlar — yetkili telefonlar (n8n K1 auth listesi; prd-randevu-n8n.md §4.3).
  // Firma (tenant_admin) kendi Randevu > Ayarlar'ından yönetir. Telefon PII →
  // şifreli + hmac (randevu.kisi_telefon ile AYNI info-string → K1 eşleşmesi tutarlı).
  // Audit'e telefon (ciphertext/hmac) YAZILMAZ — yalnız ad/aktif.
  // ===========================================================================

  async yetkiliTelefonlarGetir(user: CurrentUser) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();
    const kayitlar = await client.randevuYetkiliTelefon.findMany({
      where: { deletedAt: null },
      orderBy: [{ createdAt: "asc" }],
    });
    return Promise.all(
      kayitlar.map(async (k) => ({
        id: k.id,
        ad: k.ad,
        aktif: k.aktif,
        telefonMaskeli: telefonMaskele(
          await this.crypto.coz(
            tenantId,
            { tablo: "randevu_yetkili_telefon", kolon: "telefon_sifreli", satirId: k.id },
            k.telefonSifreli,
          ),
        ),
        createdAt: k.createdAt,
      })),
    );
  }

  async yetkiliTelefonEkle(dto: CreateYetkiliTelefonDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const e164 = telefonNormalizeEt(dto.telefon);
    if (!e164) {
      throw new AppError(
        "TELEFON_FORMAT",
        "Geçersiz telefon numarası. Lütfen +90 ile başlayan 10 haneli numaranızı girin.",
        undefined,
        422,
      );
    }

    const hmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", e164);
    const mevcut = await client.randevuYetkiliTelefon.findFirst({ where: { telefonHmac: hmac, deletedAt: null } });
    if (mevcut) throw conflict("Bu numara zaten yetkili listesinde");

    const id = this.crypto.yeniSatirId();
    const telefonSifreli = await this.crypto.sifrele(
      tenantId,
      { tablo: "randevu_yetkili_telefon", kolon: "telefon_sifreli", satirId: id },
      e164,
    );

    let kayit;
    try {
      kayit = await client.randevuYetkiliTelefon.create({
        data: {
          id,
          tenantId,
          telefonSifreli,
          telefonHmac: hmac,
          ad: dto.ad ?? null,
          aktif: dto.aktif ?? true,
          createdBy: user.userId,
        },
      });
    } catch (hata) {
      // Partial-unique yarışı (aynı numara eşzamanlı iki kez) — yumuşak 409.
      if (typeof hata === "object" && hata !== null && (hata as { code?: string }).code === "P2002") {
        throw conflict("Bu numara zaten yetkili listesinde");
      }
      throw hata;
    }

    await this.audit.log({
      action: "randevu.yetkili_telefon.ekle",
      resourceType: "randevu_yetkili_telefon",
      resourceId: kayit.id,
      newValue: { ad: kayit.ad, aktif: kayit.aktif }, // PII (telefon) loglanmaz
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { id: kayit.id, ad: kayit.ad, aktif: kayit.aktif, telefonMaskeli: telefonMaskele(e164) };
  }

  async yetkiliTelefonGuncelle(id: string, dto: UpdateYetkiliTelefonDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuYetkiliTelefon.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Yetkili telefon bulunamadı");

    const guncellendi = await client.randevuYetkiliTelefon.update({
      where: { id },
      data: {
        ...(dto.ad !== undefined ? { ad: dto.ad } : {}),
        ...(dto.aktif !== undefined ? { aktif: dto.aktif } : {}),
        updatedAt: new Date(),
        updatedBy: user.userId,
      },
    });

    await this.audit.log({
      action: "randevu.yetkili_telefon.duzenle",
      resourceType: "randevu_yetkili_telefon",
      resourceId: id,
      oldValue: { ad: eski.ad, aktif: eski.aktif },
      newValue: { ad: guncellendi.ad, aktif: guncellendi.aktif },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { id: guncellendi.id, ad: guncellendi.ad, aktif: guncellendi.aktif };
  }

  async yetkiliTelefonSil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eski = await client.randevuYetkiliTelefon.findFirst({ where: { id, deletedAt: null } });
    if (!eski) throw notFound("Yetkili telefon bulunamadı");

    await client.randevuYetkiliTelefon.update({
      where: { id },
      data: { deletedAt: new Date(), aktif: false, updatedAt: new Date(), updatedBy: user.userId },
    });

    await this.audit.log({
      action: "randevu.yetkili_telefon.sil",
      resourceType: "randevu_yetkili_telefon",
      resourceId: id,
      oldValue: { ad: eski.ad, aktif: eski.aktif },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { silindi: true };
  }

  /** `randevu.public_api.*` kapalı firmada key üretilemez (KK#8). */
  private async publicApiEntitlementDogrula(tenantId: string): Promise<void> {
    const entitlements = await this.prisma.forTenant(tenantId).entitlement.findMany({
      select: { capabilityKey: true },
    });
    const aktif = anyMatch(
      entitlements.map((e) => e.capabilityKey),
      "randevu.public_api.kullan",
    );
    if (!aktif) {
      throw validation({ tenantId: "Public API bu firmada aktif değil (randevu.public_api.*)" }, "Public API kapalı");
    }
  }

  // ===========================================================================
  // n8n/otomasyon API operasyonları (prd-randevu-n8n.md §5). Public deseniyle
  // forTenant(tenantId) kullanır (ALS yok — güvenilir sunucu yüzeyi). K1
  // (yetkili-telefon) + §7.2 KVKK erişim logu bu katmanda uygulanır.
  // ===========================================================================

  /** K1 — talepEdenTelefon yetkili listede mi? Değilse 403; öyleyse { hmac, ad }. */
  private async yetkiliTelefonDogrula(
    tenantId: string,
    talepEdenTelefon: string,
  ): Promise<{ hmac: string; ad: string | null }> {
    const e164 = telefonNormalizeEt(talepEdenTelefon);
    if (!e164) throw new AppError("TELEFON_FORMAT", "Geçersiz yetkili telefon numarası", undefined, 422);
    const hmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", e164);
    const kayit = await this.prisma.forTenant(tenantId).randevuYetkiliTelefon.findFirst({
      where: { telefonHmac: hmac, aktif: true, deletedAt: null },
    });
    if (!kayit) throw new AppError("YETKISIZ_TELEFON", "Bu numara randevu yönetimi için yetkili değil", undefined, 403);
    return { hmac, ad: kayit.ad };
  }

  /** §7.2 KVKK erişim logu — her hassas n8n erişiminde kim/ne zaman/ne/hangi veri. */
  private async n8nErisimLogu(
    tenantId: string,
    op: "ara" | "olustur" | "iptal" | "gun_blokla" | "gun_blok_kaldir" | "rapor",
    yetkili: { hmac: string; ad: string | null },
    meta: Record<string, unknown>,
    ip: string | null,
  ): Promise<void> {
    await this.audit.log({
      action: `randevu.n8n.${op}`,
      resourceType: "randevu",
      actorUserId: null,
      tenantId,
      ip,
      // audit_log.newValue (JSON) = §7.2 "meta": kim (hmac+ad), ne (tip/sorgu),
      // hangi veri (donenKayitIdler+adet). Ham telefon YAZILMAZ — yalnız hmac.
      newValue: { yetkiliTelefonHmac: yetkili.hmac, yetkiliAd: yetkili.ad, ...meta },
    });
  }

  /**
   * Katalog okuması çağrı logu (Dengeli model, Rev 0.5). PII döndürmeyen yardımcı
   * okumalarda (§5.8) "kim sordu" izini bırakır: `talepEdenTelefon` biçimini doğrular
   * (422 `TELEFON_FORMAT`) ve hafif `randevu.n8n.katalog` logu yazar. Yetkili listesine
   * BAKMAZ / REDDETMEZ — müşteri akışı da bu uçları kullanır (kurucu kararı 2026-08-18).
   */
  private async n8nKatalogErisim(
    tenantId: string,
    uc: string,
    talepEdenTelefon: string,
    ip: string | null,
  ): Promise<void> {
    const e164 = telefonNormalizeEt(talepEdenTelefon);
    if (!e164) throw new AppError("TELEFON_FORMAT", "Geçersiz telefon numarası", undefined, 422);
    const hmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", e164);
    await this.audit.log({
      action: "randevu.n8n.katalog",
      resourceType: "randevu",
      actorUserId: null,
      tenantId,
      ip,
      // Hafif iz — PII/veri dönmez; yalnız çağıran hmac + hangi uç. Ham telefon YAZILMAZ.
      newValue: { cagiranHmac: hmac, uc },
    });
  }

  /** Ham randevu satırlarını n8n yanıt şekline çözer (PII deşifre; telefon E.164). */
  private async n8nRandevulariCoz(tenantId: string, client: TenantClient, satirlar: RandevuSatir[]) {
    const calisanIdler = [...new Set(satirlar.map((s) => s.calisanId).filter((x): x is string => !!x))];
    const calisanlar = calisanIdler.length
      ? await client.randevuCalisan.findMany({ where: { id: { in: calisanIdler } } })
      : [];
    const calisanHaritasi = new Map(calisanlar.map((c) => [c.id, c.ad]));

    return Promise.all(
      satirlar.map(async (r) => ({
        id: r.id,
        ad: await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: r.id }, r.kisiAdSifreli),
        soyad: await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: r.id }, r.kisiSoyadSifreli),
        telefon: await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: r.id }, r.kisiTelefonSifreli),
        tarih: dateToTarihString(r.randevuTarih),
        saat: dateToSaatString(r.randevuSaat),
        sebepAd: r.sebepAd,
        durum: r.durum,
        kaynak: r.kaynak,
        calisanAd: r.calisanId ? (calisanHaritasi.get(r.calisanId) ?? null) : null,
      })),
    );
  }

  /** §5.1 yetki-kontrol — numara yetkili mi? (K1 muaf; PII/veri dönmez; hafif log). */
  async n8nYetkiKontrol(tenantId: string, telefon: string, ip: string | null) {
    const e164 = telefonNormalizeEt(telefon);
    if (!e164) throw new AppError("TELEFON_FORMAT", "Geçersiz telefon numarası", undefined, 422);
    const hmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", e164);
    const kayit = await this.prisma.forTenant(tenantId).randevuYetkiliTelefon.findFirst({
      where: { telefonHmac: hmac, aktif: true, deletedAt: null },
    });
    // Hafif log — veri/PII dönmediğinden §7.2 erişim logu değil (gürültüyü ayır).
    await this.audit.log({
      action: "randevu.n8n.yetki_kontrol",
      resourceType: "randevu_yetkili_telefon",
      actorUserId: null,
      tenantId,
      ip,
      newValue: { sorgulananHmac: hmac, sonuc: !!kayit },
    });
    return { yetkili: !!kayit, ad: kayit?.ad ?? null };
  }

  /** §5.2 oluştur (K1 + KVKK log) — panel/public mantığı, kaynak='n8n'. */
  async n8nRandevuOlustur(tenantId: string, dto: CreateN8nRandevuDto, ip: string | null) {
    const yetkili = await this.yetkiliTelefonDogrula(tenantId, dto.talepEdenTelefon);
    const sonuc = await this.publicRandevuOlustur(tenantId, dto, ip, "n8n");
    await this.n8nErisimLogu(tenantId, "olustur", yetkili, { donenKayitIdler: [sonuc.id], adet: 1 }, ip);
    return sonuc;
  }

  /** §5.3 iptal (K1 + KVKK log) — id VEYA telefon+tarih (Karar 4). iptal_eden=NULL. */
  async n8nRandevuIptal(tenantId: string, dto: N8nIptalDto, ip: string | null) {
    const yetkili = await this.yetkiliTelefonDogrula(tenantId, dto.talepEdenTelefon);
    const client = this.prisma.forTenant(tenantId);

    let hedef: RandevuSatir | null = null;
    if (dto.id) {
      hedef = await client.randevu.findFirst({ where: { id: dto.id, deletedAt: null } });
      if (!hedef) throw new AppError("RANDEVU_BULUNAMADI", "Randevu bulunamadı", undefined, 404);
    } else if (dto.telefon && dto.tarih) {
      const e164 = telefonNormalizeEt(dto.telefon);
      if (!e164) throw new AppError("TELEFON_FORMAT", "Geçersiz telefon numarası", undefined, 422);
      const hmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", e164);
      const adaylar = await client.randevu.findMany({
        where: {
          kisiTelefonHmac: hmac,
          randevuTarih: tarihStringToDate(dto.tarih),
          durum: { in: ["beklemede", "aktif"] },
          deletedAt: null,
        },
        orderBy: { randevuSaat: "asc" },
      });
      if (adaylar.length === 0) throw new AppError("RANDEVU_BULUNAMADI", "Randevu bulunamadı", undefined, 404);
      if (adaylar.length > 1) {
        const cozulmus = await this.n8nRandevulariCoz(tenantId, client, adaylar);
        const adaylarOzet = cozulmus.map((a) => ({ id: a.id, saat: a.saat, sebepAd: a.sebepAd, ad: a.ad, soyad: a.soyad }));
        throw new AppError("BELIRSIZ", "Birden çok randevu bulundu; id ile iptal edin", { adaylar: adaylarOzet }, 422);
      }
      hedef = adaylar[0]!;
    } else {
      throw validation({ hedef: "id veya telefon+tarih gerekli" }, "İptal hedefi eksik");
    }

    if (["tamamlandi", "gelmedi", "iptal"].includes(hedef.durum)) {
      throw new AppError("DURUM_UYGUNSUZ", "Bu randevu zaten sonlanmış", undefined, 422);
    }

    await client.randevu.update({
      where: { id: hedef.id },
      data: { durum: "iptal", iptalEden: null, iptalTarihi: new Date() },
    });
    await this.audit.log({
      action: "randevu.randevu.iptal",
      resourceType: "randevu",
      resourceId: hedef.id,
      actorUserId: null,
      tenantId,
      ip,
    });
    await this.n8nErisimLogu(tenantId, "iptal", yetkili, { donenKayitIdler: [hedef.id], adet: 1 }, ip);
    this.realtime.emitToTenant(tenantId, "randevu.randevu.iptal", { id: hedef.id });
    return { id: hedef.id, durum: "iptal" as const };
  }

  /** §5.4 ara (K1 + KVKK log) — 3 mod (tarih | telefon | isim); PII çözülü döner. */
  async n8nRandevuAra(tenantId: string, query: N8nAraQuery, ip: string | null) {
    const yetkili = await this.yetkiliTelefonDogrula(tenantId, query.talepEdenTelefon);
    const client = this.prisma.forTenant(tenantId);
    const { tip, sayfa, adet } = query;
    const skip = (sayfa - 1) * adet;
    const sorgu: Record<string, unknown> = { durum: query.durum, baslangic: query.baslangic, bitis: query.bitis };

    let toplam = 0;
    let satirlar: RandevuSatir[] = [];

    if (tip === "tarih") {
      if (!query.baslangic || !query.bitis) throw validation({ pencere: "baslangic ve bitis gerekli" }, "Tarih penceresi eksik");
      const where = {
        deletedAt: null,
        randevuTarih: { gte: tarihStringToDate(query.baslangic), lte: tarihStringToDate(query.bitis) },
        ...(query.durum ? { durum: query.durum } : {}),
      };
      toplam = await client.randevu.count({ where });
      satirlar = await client.randevu.findMany({ where, orderBy: [{ randevuTarih: "asc" }, { randevuSaat: "asc" }], skip, take: adet });
    } else if (tip === "telefon") {
      if (!query.telefon) throw validation({ telefon: "telefon gerekli" }, "Telefon eksik");
      const e164 = telefonNormalizeEt(query.telefon);
      if (!e164) throw new AppError("TELEFON_FORMAT", "Geçersiz telefon numarası", undefined, 422);
      const hmac = await this.crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", e164);
      sorgu.telefonHmac = hmac; // ham telefon DEĞİL — yalnız hmac loglanır (§7.2)
      const where = { deletedAt: null, kisiTelefonHmac: hmac, ...(query.durum ? { durum: query.durum } : {}) };
      toplam = await client.randevu.count({ where });
      satirlar = await client.randevu.findMany({ where, orderBy: [{ randevuTarih: "desc" }, { randevuSaat: "desc" }], skip, take: adet });
    } else {
      // isim — şifreli alan; tarih penceresi ZORUNLU (pencere çözülüp TR-duyarsız substring).
      if (!query.q) throw validation({ q: "arama terimi gerekli" }, "İsim terimi eksik");
      if (!query.baslangic || !query.bitis) {
        throw new AppError("ISIM_ARAMA_PENCERE_ZORUNLU", "İsim aramasında tarih penceresi zorunlu", undefined, 422);
      }
      sorgu.q = query.q;
      const where = {
        deletedAt: null,
        randevuTarih: { gte: tarihStringToDate(query.baslangic), lte: tarihStringToDate(query.bitis) },
        ...(query.durum ? { durum: query.durum } : {}),
      };
      const pencere = await client.randevu.findMany({ where, orderBy: [{ randevuTarih: "asc" }, { randevuSaat: "asc" }] });
      const terim = query.q.toLocaleLowerCase("tr");
      const eslesenler: RandevuSatir[] = [];
      for (const r of pencere) {
        const ad = await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: r.id }, r.kisiAdSifreli);
        const soyad = await this.crypto.coz(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: r.id }, r.kisiSoyadSifreli);
        if (`${ad} ${soyad}`.toLocaleLowerCase("tr").includes(terim)) eslesenler.push(r);
      }
      toplam = eslesenler.length;
      satirlar = eslesenler.slice(skip, skip + adet);
    }

    const randevular = await this.n8nRandevulariCoz(tenantId, client, satirlar);
    await this.n8nErisimLogu(
      tenantId,
      "ara",
      yetkili,
      { tip, sorgu, donenKayitIdler: randevular.map((r) => r.id), adet: randevular.length },
      ip,
    );
    return { toplam, sayfa, adet, randevular };
  }

  /**
   * §5.5 rapor — Dengeli model (Rev 0.5): işletme KPI'sı → K1 (yetkili telefon)
   * ZORUNLU + KVKK log. Yetkisiz numara 403 `YETKISIZ_TELEFON`. Özet KPI; ops. detay.
   */
  async n8nRapor(tenantId: string, query: N8nRaporQuery, ip: string | null) {
    const yetkili = await this.yetkiliTelefonDogrula(tenantId, query.talepEdenTelefon);
    const ozet = await this.raporOzetHesapla(this.prisma.forTenant(tenantId), query.baslangic, query.bitis);
    await this.n8nErisimLogu(
      tenantId,
      "rapor",
      yetkili,
      { baslangic: ozet.aralik.baslangic, bitis: ozet.aralik.bitis, detay: query.detay },
      ip,
    );
    if (!query.detay) return { donem: ozet.aralik, kpi: ozet.kpi };
    // detay: raporDetay forCurrentTenant kullanır → n8n tenantId'siyle ALS bağlamında sar.
    const detay = await runWithTenant(tenantId, () =>
      this.raporDetay({ userId: "", tenantId, role: "tenant_user" } as CurrentUser, {
        baslangic: query.baslangic,
        bitis: query.bitis,
        gruplama: "gunluk",
      }),
    );
    return { donem: ozet.aralik, kpi: ozet.kpi, detay };
  }

  // ── §5.8 katalog okumaları — çağrı telefonu zorunlu + hafif log (reddetmez) ──────
  // Her biri: n8nKatalogErisim (doğrula+logla) → mevcut public okuma metodu.

  async n8nMusaitGunler(tenantId: string, talepEdenTelefon: string, ip: string | null) {
    await this.n8nKatalogErisim(tenantId, "musait-gunler", talepEdenTelefon, ip);
    return this.publicMusaitGunler(tenantId);
  }

  async n8nMusaitSaatler(tenantId: string, tarih: string, talepEdenTelefon: string, ip: string | null) {
    await this.n8nKatalogErisim(tenantId, "musait-saatler", talepEdenTelefon, ip);
    return this.publicMusaitSaatler(tenantId, tarih);
  }

  async n8nSebepler(tenantId: string, dil: string | undefined, talepEdenTelefon: string, ip: string | null) {
    await this.n8nKatalogErisim(tenantId, "sebepler", talepEdenTelefon, ip);
    return this.publicSebepler(tenantId, dil);
  }

  async n8nCalisanlar(tenantId: string, talepEdenTelefon: string, ip: string | null) {
    await this.n8nKatalogErisim(tenantId, "calisanlar", talepEdenTelefon, ip);
    return this.publicCalisanlar(tenantId);
  }

  async n8nDiller(tenantId: string, talepEdenTelefon: string, ip: string | null) {
    await this.n8nKatalogErisim(tenantId, "diller", talepEdenTelefon, ip);
    return this.publicDiller(tenantId);
  }

  async n8nKvkkMetin(tenantId: string, dil: string | undefined, talepEdenTelefon: string, ip: string | null) {
    await this.n8nKatalogErisim(tenantId, "kvkk-metin", talepEdenTelefon, ip);
    return this.publicKvkkMetin(tenantId, dil);
  }

  /** §5.6 gün blokla (K1 + KVKK log) — blokla + o günün verisini döndür (Karar 3). */
  async n8nGunBlokla(tenantId: string, dto: N8nGunBloklaDto, ip: string | null) {
    const yetkili = await this.yetkiliTelefonDogrula(tenantId, dto.talepEdenTelefon);
    const client = this.prisma.forTenant(tenantId);
    const tarih = tarihStringToDate(dto.tarih);

    // Tatil idempotent — yoksa oluştur (createdBy=NULL; oturum yok).
    const mevcutTatil = await client.randevuTatil.findFirst({ where: { tarih } });
    if (!mevcutTatil) {
      await client.randevuTatil.create({ data: { tenantId, tarih, aciklama: dto.aciklama ?? null, createdBy: null } });
    }

    const etkilenen = await client.randevu.findMany({
      where: { randevuTarih: tarih, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
      orderBy: { randevuSaat: "asc" },
    });

    let iptalEdilenSayisi: number | null = null;
    if (dto.iptalEt) {
      if (etkilenen.length) {
        await client.randevu.updateMany({
          where: { id: { in: etkilenen.map((e) => e.id) } },
          data: { durum: "iptal", iptalEden: null, iptalTarihi: new Date() },
        });
        for (const e of etkilenen) this.realtime.emitToTenant(tenantId, "randevu.randevu.iptal", { id: e.id });
      }
      iptalEdilenSayisi = etkilenen.length;
    }

    const cozulmus = await this.n8nRandevulariCoz(tenantId, client, etkilenen);
    const etkilenenRandevular = cozulmus.map((r) => ({
      id: r.id,
      saat: r.saat,
      ad: r.ad,
      soyad: r.soyad,
      telefon: r.telefon,
      sebepAd: r.sebepAd,
      durum: dto.iptalEt ? "iptal" : r.durum,
    }));

    await this.n8nErisimLogu(
      tenantId,
      "gun_blokla",
      yetkili,
      { tarih: dto.tarih, iptalEt: dto.iptalEt, donenKayitIdler: etkilenen.map((e) => e.id), adet: etkilenen.length },
      ip,
    );
    return { tarih: dto.tarih, bloklandi: true, etkilenenRandevular, iptalEdilenSayisi };
  }

  /** §5.7 gün bloğunu kaldır (K1). */
  async n8nGunBlokKaldir(tenantId: string, tarihStr: string, talepEdenTelefon: string, ip: string | null) {
    const yetkili = await this.yetkiliTelefonDogrula(tenantId, talepEdenTelefon);
    const client = this.prisma.forTenant(tenantId);
    const tatil = await client.randevuTatil.findFirst({ where: { tarih: tarihStringToDate(tarihStr) } });
    if (!tatil) throw new AppError("BLOK_YOK", "Bu tarih için gün bloğu yok", undefined, 404);
    await client.randevuTatil.delete({ where: { id: tatil.id } });
    await this.n8nErisimLogu(tenantId, "gun_blok_kaldir", yetkili, { tarih: tarihStr }, ip);
    return { tarih: tarihStr, bloklandi: false };
  }
}
