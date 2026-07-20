/**
 * assertAlanSifreli — PII kolonunun DB'de gerçekten şifreli olduğunu doğrular
 * (dosyalar/prd-randevu.md Not #16, SECURITY.md §13 format: "v1:<iv>:<tag>:<ct>").
 * Randevu, `hassasAlanlar` ilan eden ilk modül olduğundan bu yardımcı burada
 * doğar; sonraki PII modülleri de aynı deseni kullanabilir.
 */
export function assertAlanSifreli(deger: string | null | undefined, duzMetinIcermemeli?: string): void {
  if (!deger) {
    throw new Error("assertAlanSifreli: değer boş/null — şifreli bir kolon bekleniyordu");
  }
  const parcalar = deger.split(":");
  if (parcalar.length !== 4 || parcalar[0] !== "v1") {
    throw new Error(`assertAlanSifreli: "${deger}" "v1:<iv>:<tag>:<ct>" formatında değil`);
  }
  if (duzMetinIcermemeli && deger.includes(duzMetinIcermemeli)) {
    throw new Error(`assertAlanSifreli: şifreli değer düz metni içeriyor: "${duzMetinIcermemeli}"`);
  }
}
