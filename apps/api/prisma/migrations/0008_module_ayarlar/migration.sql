-- 0008_module_ayarlar — platform (ana) modül ayarları + kota tavanları
-- (MODULE-STANDARD §1.17 "Modül Platform Ayarları & Kota").
-- Tek jenerik jsonb kolon: `tenant_module.ayarlar` (0007) ile birebir simetrik.
-- `module` global tablo (RLS yok) → prisma.admin ile erişilir; ek politika gerekmez.

ALTER TABLE "module" ADD COLUMN "ayarlar" JSONB;
