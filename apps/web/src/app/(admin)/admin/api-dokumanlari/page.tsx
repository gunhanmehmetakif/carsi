'use client';

/**
 * /admin/api-dokumanlari — Süper admin API Dokümanları ana sayfası (modül seçici).
 *
 * §1.19 "Modül Dış API'leri" üstüne jenerik: manifestlerde `firmaModulApiler` ilan
 * eden modülleri listeler; bir modül seçilince /admin/api-dokumanlari/{id} açılır.
 * Yeni dış-API'li modül eklendiğinde kendiliğinden burada görünür.
 *
 * NOT: Bu sayfa Topbar'daki (yalnız platform_admin) "API Dokümanları" butonundan
 * açılır. Middleware rol soft-redirect'i (platform_admin → /admin dışına çıkamaz)
 * nedeniyle doküman /admin altında yaşar.
 */
import { BookText } from 'lucide-react';

import { PageHeader } from '@/components/core/PageHeader';
import { EmptyState } from '@/components/ui/empty-state';
import { moduleManifests } from '@/lib/manifests';
import { ModulKartListesi } from '@/components/api-docs';

export default function AdminApiDokumanlariPage() {
  const apiliModuller = moduleManifests.filter((m) => (m.firmaModulApiler?.length ?? 0) > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="API Dokümanları"
        aciklama="Entegratöre (firma web sitesi) açık modül API'leri. Bir modül seçerek tam sözleşmeyi görüntüleyin."
      />

      {apiliModuller.length === 0 ? (
        <EmptyState ikon={BookText} baslik="Dış API yok" aciklama="Henüz dış API ilan eden bir modül bulunmuyor." className="py-16" />
      ) : (
        <ModulKartListesi moduller={apiliModuller} />
      )}
    </div>
  );
}
