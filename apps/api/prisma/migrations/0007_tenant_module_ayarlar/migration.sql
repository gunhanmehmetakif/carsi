-- 0007_tenant_module_ayarlar — firma-bazlı modül ayarları (MODULE-STANDARD "Modül Ayar Şeması").
-- Tek jenerik jsonb kolon: her modül kendi ayarSemasi'nı manifestinde ilan eder,
-- değerler burada saklanır. Yeni tablo yok → tenant_module'ün mevcut fail-closed
-- RLS'i (0002_rls) aynen geçerli; ek politika gerekmez.

ALTER TABLE "tenant_module" ADD COLUMN "ayarlar" JSONB;
