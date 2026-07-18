/**
 * CryptoService — firma bazlı PII şifreleme (envelope encryption) — SECURITY.md §13.
 *
 *   KEK (env, DB'de YOK)  --sarar-->  DEK (firma başına rastgele 32 byte, tenant_dek)
 *   DEK                   --şifreler-->  PII (*_sifreli)
 *   DEK  --HKDF-->  subkey  --HMAC-->  blind index (*_hmac)
 *
 * Tehdit modeli: **DB'ye erişen okuyamaz.** Dump/yedek/replica/DBA yalnız ciphertext
 * ve KEK-ile-sarılı DEK görür; KEK env'de olduğu için çözemez. Platform operatörü
 * (uygulama + KEK) çözebilir — kabul edilen sınır; firma paneli telefonu gösterecekse
 * sunucunun çözmesi zorunludur. Hukuki tarafı (DPA/aydınlatma metni) ayrı bir iştir.
 *
 * ŞEFFAF DEĞİL — bilinçli. Şifreleme Prisma extension'ına gömülmedi çünkü:
 *   (a) rastgele IV'li AES-GCM ile şifreli kolonda `where` eşitliği ve `orderBy`
 *       çalışmaz; extension bunu çözemez, yalnız gizler (sessiz hata üretir),
 *   (b) `RlsBypassService`/`prisma.admin` yolu extension'dan geçmez → kısmen
 *       şifreli, tutarsız veri riski,
 *   (c) nested include/select için kırılgan recursive args walking gerekir.
 * Bu yüzden modüller `sifrele()`/`coz()`'ü AÇIKÇA çağırır; boot'taki manifest
 * doğrulaması (`hassasAlanlar`) bunu unutmayı zorlaştırır.
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";
import { RlsBypassService } from "../tenant/rls-bypass.service";
import { KEK_PROVIDER, type KekProvider } from "./kek-provider";

/**
 * Şifreli değerin bağlandığı satır/kolon kimliği (AAD — Additional Authenticated Data).
 *
 * AAD, ciphertext'i ait olduğu yere kriptografik olarak bağlar: DB'ye YAZMA erişimi
 * olan biri bir ciphertext'i başka bir satıra/kolona kopyalarsa, GCM bütünlük
 * doğrulaması çözmeyi reddeder (örn. iki müşterinin telefonunu takas etmek).
 *
 * `satirId` ZORUNLUDUR — bu, çağıranı id'yi INSERT'ten ÖNCE üretmeye zorlar
 * (`CryptoService.yeniSatirId()`). SCHEMA.md §0.1'in `gen_random_uuid()` default'u
 * yerinde kalır (yalnız id verilmediğinde devreye girer) → konvansiyon kırılmaz.
 */
export interface AadAlanKimligi {
  /** Fiziksel tablo adı, örn. "randevu". */
  tablo: string;
  /** Fiziksel kolon adı, örn. "kisi_telefon_sifreli". */
  kolon: string;
  /** Satırın id'si — INSERT'ten önce üretilmiş olmalı. */
  satirId: string;
}

/** Ciphertext format sürümü. Değişirse (örn. DEK rotasyonu) `v2` eklenir; okuma geriye dönük kalır. */
const FORMAT_V1 = "v1";
/** DEK cache'inde platform kapsamının (tenantId = null) anahtarı. */
const PLATFORM_CACHE_ANAHTARI = "__platform__";
const GCM_IV_UZUNLUK = 12;
const DEK_UZUNLUK = 32;

@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name);

  /**
   * Çözülmüş DEK'ler — YALNIZ process belleği. Redis'e/diske ASLA yazılmaz:
   * düz DEK'i başka bir veri deposuna koymak, DEK'i DB'den uzak tutma amacını
   * geçersiz kılardı.
   *
   * Ölçek: ~100 firma × 32 byte ≈ 3 KB → LRU/eviction gereksiz (YAGNI).
   * KEK rotasyonu ham DEK'i DEĞİŞTİRMEZ (yalnız onu saran KEK değişir), bu yüzden
   * rotasyon cache invalidation gerektirmez.
   */
  private readonly dekCache = new Map<string, Buffer>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly rlsBypass: RlsBypassService,
    @Inject(KEK_PROVIDER) private readonly kekProvider: KekProvider,
  ) {}

  /**
   * Şifreli alanı olan bir satır için id üretir. AAD satır id'sine bağlı olduğundan
   * id, INSERT'ten önce bilinmelidir: bu değeri hem `sifrele()`'ye hem `create({data:{id}})`'ye ver.
   */
  yeniSatirId(): string {
    return randomUUID();
  }

  // ---------------------------------------------------------------------------
  // Şifreleme / çözme
  // ---------------------------------------------------------------------------

  /**
   * Düz metni o firmanın DEK'iyle şifreler.
   * @param tenantId firma id'si; `null` = platform kapsamı (örn. TOTP)
   * @returns "v1:<iv>:<authTag>:<ciphertext>" (hex)
   */
  async sifrele(
    tenantId: string | null,
    alan: AadAlanKimligi,
    duzMetin: string,
  ): Promise<string> {
    const dek = await this.dekAl(tenantId);
    const iv = randomBytes(GCM_IV_UZUNLUK);
    const cipher = createCipheriv("aes-256-gcm", dek, iv);
    cipher.setAAD(this.aad(tenantId, alan));

    const sifreli = Buffer.concat([
      cipher.update(duzMetin, "utf8"),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return [
      FORMAT_V1,
      iv.toString("hex"),
      authTag.toString("hex"),
      sifreli.toString("hex"),
    ].join(":");
  }

  /**
   * Şifreli değeri çözer. AAD uyuşmazsa (ciphertext başka satıra/kolona/firmaya
   * taşınmışsa) veya veri kurcalanmışsa GCM doğrulaması **hata fırlatır** — sessizce
   * yanlış veri dönmez.
   */
  async coz(
    tenantId: string | null,
    alan: AadAlanKimligi,
    sifreliMetin: string,
  ): Promise<string> {
    const parcalar = sifreliMetin.split(":");
    if (parcalar.length !== 4 || parcalar[0] !== FORMAT_V1) {
      throw new Error(
        `Geçersiz şifreli değer formatı (${alan.tablo}.${alan.kolon}): "${FORMAT_V1}:<iv>:<tag>:<ct>" bekleniyordu.`,
      );
    }
    const [, ivHex, authTagHex, ciphertextHex] = parcalar;

    const dek = await this.dekAl(tenantId);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      dek,
      Buffer.from(ivHex!, "hex"),
    );
    decipher.setAAD(this.aad(tenantId, alan));
    decipher.setAuthTag(Buffer.from(authTagHex!, "hex"));

    try {
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertextHex!, "hex")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      // Ham kripto hatasını sızdırma; ama teşhis için yeri logla.
      throw new Error(
        `Şifre çözme başarısız (${alan.tablo}.${alan.kolon}, satır ${alan.satirId}): ` +
          `veri kurcalanmış, başka bir satıra/kolona ait ya da yanlış anahtarla şifrelenmiş olabilir.`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Blind index (deterministik HMAC)
  // ---------------------------------------------------------------------------

  /**
   * Şifreli alanda eşitlik araması için deterministik blind index üretir
   * (örn. "bu telefon son 7 günde kullanılmış mı?").
   *
   * Anahtar, firmanın kendi DEK'inden HKDF ile türetilir → **aynı değer farklı
   * firmalarda FARKLI hmac üretir**. Firmalar arası korelasyon (örn. "bu telefon
   * hem X kliniğinde hem Y merkezinde randevu almış") tasarımdan imkânsızdır;
   * tek global pepper kullanan bir tasarımda bu mümkün olurdu.
   *
   * DEK doğrudan MAC anahtarı olarak KULLANILMAZ (anahtar ayrımı ilkesi: bir AEAD
   * anahtarı aynı zamanda MAC anahtarı olmamalı).
   *
   * @param amac alan başına ayrı subkey türetir, örn. "randevu.kisi_telefon".
   *             Bir alanın index'i sızsa bile diğerlerinin korelasyonuna yaramaz.
   * @param duzMetin ÇAĞIRAN normalize etmelidir (telefon boşluk/tire vb.) —
   *                 aksi halde eşitlik araması sessizce ıskalar.
   */
  async hmacHesapla(
    tenantId: string | null,
    amac: string,
    duzMetin: string,
  ): Promise<string> {
    const dek = await this.dekAl(tenantId);
    const subkey = Buffer.from(
      hkdfSync("sha256", dek, Buffer.alloc(0), `kodbox:hmac:${amac}`, 32),
    );
    return createHmac("sha256", subkey).update(duzMetin, "utf8").digest("hex");
  }

  // ---------------------------------------------------------------------------
  // DEK yaşam döngüsü
  // ---------------------------------------------------------------------------

  /**
   * Firmanın DEK'ini garanti eder (yoksa üretir). Idempotent ve yarış-güvenli.
   * `FirmalarService.olustur()` çağırır; ayrıca her kripto işleminden önce
   * güvenlik ağı olarak çalışır (mevcut firmalar / backfill).
   */
  async tenantDekGarantiEt(tenantId: string): Promise<void> {
    await this.dekAl(tenantId);
  }

  /** DEK'i cache'ten veya DB'den alır; yoksa üretir. */
  private async dekAl(tenantId: string | null): Promise<Buffer> {
    const cacheAnahtari = tenantId ?? PLATFORM_CACHE_ANAHTARI;
    const cachedeki = this.dekCache.get(cacheAnahtari);
    if (cachedeki) return cachedeki;

    const dek = (await this.dekOku(tenantId)) ?? (await this.dekUret(tenantId));
    this.dekCache.set(cacheAnahtari, dek);
    return dek;
  }

  /**
   * DEK'i DB'den okur ve KEK ile açar.
   *
   * `RlsBypassService` üzerinden gider: bypass'ın TEK kapısı odur ve her kullanımı
   * `audit_log`'a (`is_rls_bypass=true`) yazar. Bu **sıcak yol değildir** — DEK
   * cache'lendiği için bu okuma process başına firma başına bir kez olur; asıl sık
   * çağrılan `coz()` DB'ye hiç gitmez. Dolayısıyla audit hem ucuz hem de insider/adli
   * senaryoda tam ihtiyaç duyulan sinyaldir: "hangi firmanın DEK'i ne zaman açıldı".
   */
  private async dekOku(tenantId: string | null): Promise<Buffer | null> {
    const satir = await this.rlsBypass.run(
      {
        action: "core.tenant_dek.oku",
        resourceType: "tenant_dek",
        resourceId: tenantId,
        tenantId,
      },
      (admin) => admin.tenantDek.findFirst({ where: { tenantId } }),
    );
    if (!satir) return null;

    const kek = this.kekProvider.getKekByVersiyon(satir.kekVersiyon);
    return this.kekIleCoz(kek, satir.dekSifreli, tenantId);
  }

  /**
   * Yeni DEK üretir, aktif KEK ile sarar ve yazar.
   *
   * Yarış: iki istek aynı anda "DEK yok" görebilir. Bu durumda ikinci INSERT
   * benzersizlik indeksine (firma için `tenant_dek_tenant_id_key`, platform için
   * `tenant_dek_platform_tek_idx`) takılır → P2002 yakalanır ve kazanan satır
   * yeniden okunur. Böylece iki farklı DEK'in üretilip "biriyle şifrelenip
   * diğeriyle çözülmeye çalışılan" sessiz veri kaybı imkânsızdır.
   */
  private async dekUret(tenantId: string | null): Promise<Buffer> {
    const dek = randomBytes(DEK_UZUNLUK);
    const { kek, versiyon } = this.kekProvider.getAktifKek();
    const dekSifreli = this.kekIleSar(kek, dek, tenantId);

    try {
      await this.rlsBypass.run(
        {
          action: "core.tenant_dek.olustur",
          resourceType: "tenant_dek",
          resourceId: tenantId,
          tenantId,
          newValue: { kekVersiyon: versiyon },
        },
        (admin) =>
          admin.tenantDek.create({
            data: { tenantId, dekSifreli, kekVersiyon: versiyon },
          }),
      );
      this.logger.log(
        `DEK üretildi — kapsam: ${tenantId ?? "platform"}, KEK v${versiyon}`,
      );
      return dek;
    } catch (err) {
      if (!this.benzersizlikIhlaliMi(err)) throw err;

      // Yarışı kaybettik — kazananın DEK'ini oku. ASLA yeni ürettiğimizi kullanma.
      const kazanan = await this.dekOku(tenantId);
      if (!kazanan) {
        throw new Error(
          `DEK yarışı çözülemedi (kapsam: ${tenantId ?? "platform"}): benzersizlik ihlali alındı ama satır okunamadı.`,
        );
      }
      return kazanan;
    }
  }

  private benzersizlikIhlaliMi(err: unknown): boolean {
    return (
      typeof err === "object" &&
      err !== null &&
      (err as { code?: string }).code === "P2002"
    );
  }

  // ---------------------------------------------------------------------------
  // KEK ile DEK sarma/açma (zarfın dış katmanı)
  // ---------------------------------------------------------------------------

  /** AAD, DEK'i kapsamına bağlar → bir firmanın sarılı DEK'i başka firmanın satırına taşınamaz. */
  private dekAad(tenantId: string | null): Buffer {
    return Buffer.from(`tenant_dek:${tenantId ?? "platform"}`, "utf8");
  }

  private kekIleSar(kek: Buffer, dek: Buffer, tenantId: string | null): string {
    const iv = randomBytes(GCM_IV_UZUNLUK);
    const cipher = createCipheriv("aes-256-gcm", kek, iv);
    cipher.setAAD(this.dekAad(tenantId));
    const sarili = Buffer.concat([cipher.update(dek), cipher.final()]);
    return [
      FORMAT_V1,
      iv.toString("hex"),
      cipher.getAuthTag().toString("hex"),
      sarili.toString("hex"),
    ].join(":");
  }

  private kekIleCoz(
    kek: Buffer,
    dekSifreli: string,
    tenantId: string | null,
  ): Buffer {
    const parcalar = dekSifreli.split(":");
    if (parcalar.length !== 4 || parcalar[0] !== FORMAT_V1) {
      throw new Error(
        `tenant_dek satırı bozuk (kapsam: ${tenantId ?? "platform"}): geçersiz format.`,
      );
    }
    const [, ivHex, authTagHex, sariliHex] = parcalar;

    const decipher = createDecipheriv(
      "aes-256-gcm",
      kek,
      Buffer.from(ivHex!, "hex"),
    );
    decipher.setAAD(this.dekAad(tenantId));
    decipher.setAuthTag(Buffer.from(authTagHex!, "hex"));

    try {
      return Buffer.concat([
        decipher.update(Buffer.from(sariliHex!, "hex")),
        decipher.final(),
      ]);
    } catch {
      // En olası sebep: YANLIŞ KEK. Yani env'deki KEK, bu DEK'i saran KEK değil.
      throw new Error(
        `DEK açılamadı (kapsam: ${tenantId ?? "platform"}): KEK yanlış ya da satır kurcalanmış. ` +
          `Bu firmanın PII'si bu KEK ile OKUNAMAZ — doğru KEK'i geri yüklemeden yazma yapmayın (SECURITY.md §13).`,
      );
    }
  }

  /** AAD: değeri firmaya + tabloya + kolona + satıra bağlar. */
  private aad(tenantId: string | null, alan: AadAlanKimligi): Buffer {
    return Buffer.from(
      `${tenantId ?? "platform"}:${alan.tablo}:${alan.kolon}:${alan.satirId}`,
      "utf8",
    );
  }
}
