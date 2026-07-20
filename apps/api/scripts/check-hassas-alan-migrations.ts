/**
 * check-hassas-alan-migrations — CI statik script (SECURITY.md §13, PRD
 * dosyalar/prd-randevu.md Not #16: "Faz 2'de ertelenen CI statik script ...
 * bu modülle birlikte yazılır").
 *
 * `ModulesRegistryService.validateHassasAlanSemasi()` yalnız BOOT ANINDA, gerçek
 * bir Postgres bağlantısıyla kolonun var/text olduğunu doğrular. Bu script onun
 * DB'siz, PR-zamanlı ön-kontrolüdür: her manifest `hassasAlan` için, migration
 * SQL dosyalarından BİRİNDE o tablonun `CREATE TABLE` bloğu içinde ilgili kolonun
 * `TEXT` tipinde tanımlandığını statik olarak arar. Henüz bir CI pipeline
 * (GitHub Actions vb.) kurulu değil (repo'da .github/workflows yok) — bu script
 * bağımsız çalıştırılabilir bir kapı olarak yazıldı; CI kurulduğunda doğrudan
 * bir adım olarak eklenir.
 *
 * Çalıştırma: pnpm --filter @kodbox/api check:hassas-alan
 * Çıkış kodu: 0 = tüm hassasAlanlar migration'da doğrulandı; 1 = en az bir eksik/hatalı.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { registeredModules } from "../src/core/modules/registered-modules";

const MIGRATIONS_DIR = join(__dirname, "..", "prisma", "migrations");

function tumMigrationIcerigi(): string {
  const klasorler = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  return klasorler
    .map((k) => {
      try {
        return readFileSync(join(MIGRATIONS_DIR, k, "migration.sql"), "utf8");
      } catch {
        return "";
      }
    })
    .join("\n-- ==== dosya sonu ====\n");
}

/**
 * Bir tablonun `CREATE TABLE "tablo" ( ... );` bloğunu (yalnız ilk eşleşme) döner.
 * Basit dengeleme: açılış parantezinden sonraki ilk `);` bloğun sonu sayılır —
 * migration şablonundaki (MODULE-STANDARD §3.3) düz kolon listeleri için yeterli.
 */
function createTableBlogu(icerik: string, tablo: string): string | null {
  const baslangicRe = new RegExp(`CREATE TABLE\\s+"${tablo}"\\s*\\(`, "i");
  const m = baslangicRe.exec(icerik);
  if (!m) return null;
  const bitisIdx = icerik.indexOf(");", m.index);
  if (bitisIdx === -1) return null;
  return icerik.slice(m.index, bitisIdx);
}

/** Blok içinde `"kolon"` ... `TEXT` (aynı satırda, tip bildirimi) var mı? */
function kolonTextMi(blok: string, kolon: string): boolean {
  const satirRe = new RegExp(`"${kolon}"\\s+TEXT\\b`, "i");
  return satirRe.test(blok);
}

function main(): void {
  const icerik = tumMigrationIcerigi();
  const hatalar: string[] = [];
  let toplamKontrol = 0;

  for (const modul of registeredModules) {
    for (const alan of modul.hassasAlanlar) {
      const kolonlar = [alan.kolonSifreli, ...(alan.kolonHmac ? [alan.kolonHmac] : [])];
      const blok = createTableBlogu(icerik, alan.tablo);

      for (const kolon of kolonlar) {
        toplamKontrol++;
        if (!kolon.endsWith("_sifreli") && !kolon.endsWith("_hmac")) {
          hatalar.push(
            `[${modul.id}] "${alan.tablo}.${kolon}": _sifreli/_hmac soneki yok (SECURITY.md §13 konvansiyonu).`,
          );
          continue;
        }
        if (!blok) {
          hatalar.push(
            `[${modul.id}] "${alan.tablo}": CREATE TABLE bloğu hiçbir migration dosyasında bulunamadı.`,
          );
          continue;
        }
        if (!kolonTextMi(blok, kolon)) {
          hatalar.push(
            `[${modul.id}] "${alan.tablo}.${kolon}": migration'da TEXT tipinde tanımlı değil ` +
              `(veya hiç yok) — hassasAlan ilanı ile şema uyuşmuyor.`,
          );
        }
      }
    }
  }

  if (hatalar.length > 0) {
    console.error(`check-hassas-alan-migrations: ${hatalar.length} hata bulundu:\n`);
    for (const h of hatalar) console.error(`  ✗ ${h}`);
    process.exit(1);
  }

  console.log(
    `check-hassas-alan-migrations: OK — ${toplamKontrol} hassas kolon migration'da TEXT olarak doğrulandı.`,
  );
}

main();
