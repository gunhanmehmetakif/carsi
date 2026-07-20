/**
 * Randevu — hassasAlanlar boot doğrulaması, GERÇEK DB ile (PRD R0 çıkış kriteri;
 * SECURITY.md §13, MODULE-STANDARD §1.9/§2.1).
 *
 * `core/modules/hassas-alan-sozlesme.spec.ts` yalnız isim konvansiyonunu (DB'siz)
 * test eder. Asıl "kolon gerçekten şemada var mı + text mi" kontrolü
 * `ModulesRegistryService.validateHassasAlanSemasi()`'de (private) gerçek bir
 * `information_schema` sorgusuyla yapılır ve yalnız gerçek DB ile sınanabilir —
 * bu dosya tam olarak o kısmı kapatır ("hassasAlanlar artık ölü bir etiket değil,
 * ihlali boot'u durdurur" iddiasının uçtan uca kanıtı).
 *
 * `ModulesRegistryService.onModuleInit()` PUBLIC'tir ve ilk iş `validateManifests()`
 * çağırır — bu, gerçek Nest bootstrap sırasının birebir aynısıdır. Negatif senaryo
 * için `registeredModules` dizisindeki randevu manifestinin `hassasAlanlar` alanı
 * GEÇİCİ olarak bozulur (array referansı mutable — üretim kodu değişmez) ve
 * `finally` ile orijinaline döndürülür.
 */
import { PrismaService } from "../src/core/prisma/prisma.service";
import { AuditService } from "../src/common/audit.service";
import { ModulesRegistryService } from "../src/core/modules/modules-registry.service";
import { registeredModules } from "../src/core/modules/registered-modules";

let prisma: PrismaService;
let audit: AuditService;
let registry: ModulesRegistryService;

beforeAll(async () => {
  prisma = new PrismaService();
  await prisma.onModuleInit();
  audit = new AuditService(prisma);
  registry = new ModulesRegistryService(prisma, audit);
});

afterAll(async () => {
  await prisma.onModuleDestroy();
});

describe("Randevu — hassasAlanlar boot doğrulaması (gerçek information_schema)", () => {
  it("gerçek şemaya karşı geçer — randevu'nun 6 hassas alanı gerçekten var ve text (boot durmaz)", async () => {
    await expect(registry.onModuleInit()).resolves.not.toThrow();
  });

  it("kolonSifreli var-olmayan bir isimle değiştirilirse boot DURUR (\"YOK\" hatası)", async () => {
    const randevu = registeredModules.find((m) => m.id === "randevu");
    if (!randevu) throw new Error("randevu manifest registeredModules'ta bulunamadı");

    const orijinal = randevu.hassasAlanlar;
    randevu.hassasAlanlar = [{ tablo: "randevu", kolonSifreli: "olmayan_kolon_sifreli" }];

    try {
      await expect(registry.onModuleInit()).rejects.toThrow(/veritabanında YOK/);
    } finally {
      randevu.hassasAlanlar = orijinal;
    }
  });

  it("düzeltme sonrası tekrar geçer (test izolasyonu doğrulaması — global mutasyon sızmadı)", async () => {
    await expect(registry.onModuleInit()).resolves.not.toThrow();
  });
});
