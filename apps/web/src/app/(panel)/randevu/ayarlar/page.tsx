'use client';

/**
 * Randevu — Ayarlar (/randevu/ayarlar) · PRD §8 "Ayarlar — 2-grup tab".
 * Üst sekme 1 (Temel Ayarlar): Genel · Çalışma Saatleri · Tatiller.
 * Üst sekme 2 (İçerik Yönetimi): Çalışanlar · Sebepler · Etiketler · Diller ·
 * KVKK Metinleri (R2'de MİNİMAL — bkz. KvkkMetinleriTab.tsx dosya başı notu;
 * sürüm geçmişi/çoklu dil/platform ekranı R3).
 */
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { PageHeader } from '@/components/core/PageHeader';
import { useAbility } from '@/lib/ability';

import { GenelAyarlarTab } from '@/modules/randevu/components/GenelAyarlarTab';
import { CalismaSaatleriTab } from '@/modules/randevu/components/CalismaSaatleriTab';
import { TatillerTab } from '@/modules/randevu/components/TatillerTab';
import { CalisanlarTab } from '@/modules/randevu/components/CalisanlarTab';
import { SebeplerTab } from '@/modules/randevu/components/SebeplerTab';
import { EtiketlerTab } from '@/modules/randevu/components/EtiketlerTab';
import { DillerTab } from '@/modules/randevu/components/DillerTab';
import { KvkkMetinleriTab } from '@/modules/randevu/components/KvkkMetinleriTab';
import { YetkiliTelefonlarTab } from '@/modules/randevu/components/YetkiliTelefonlarTab';

export default function RandevuAyarlarPage() {
  const ability = useAbility();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  if (!canYonet) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Ayarlar" geri={{ yol: '/randevu' }} />
        <div className="rounded-md border border-core-border bg-core-surface p-6">
          <p className="text-sm text-core-muted">Bu sayfaya erişim yetkiniz yok.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Randevu Ayarları"
        aciklama="Çalışma saatleri, tatiller, sebepler ve içerik yönetimi."
        geri={{ yol: '/randevu' }}
      />

      <Tabs defaultValue="temel">
        <TabsList>
          <TabsTrigger value="temel">Temel Ayarlar</TabsTrigger>
          <TabsTrigger value="icerik">İçerik Yönetimi</TabsTrigger>
        </TabsList>

        <TabsContent value="temel">
          <Tabs defaultValue="genel">
            <TabsList>
              <TabsTrigger value="genel">Genel</TabsTrigger>
              <TabsTrigger value="calisma-saatleri">Çalışma Saatleri</TabsTrigger>
              <TabsTrigger value="tatiller">Tatiller</TabsTrigger>
            </TabsList>
            <TabsContent value="genel"><GenelAyarlarTab /></TabsContent>
            <TabsContent value="calisma-saatleri"><CalismaSaatleriTab /></TabsContent>
            <TabsContent value="tatiller"><TatillerTab /></TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="icerik">
          <Tabs defaultValue="calisanlar">
            <TabsList>
              <TabsTrigger value="calisanlar">Çalışanlar</TabsTrigger>
              <TabsTrigger value="sebepler">Sebepler</TabsTrigger>
              <TabsTrigger value="etiketler">Etiketler</TabsTrigger>
              <TabsTrigger value="diller">Diller</TabsTrigger>
              <TabsTrigger value="yetkili-telefonlar">Yetkili Numaralar</TabsTrigger>
              <TabsTrigger value="kvkk">KVKK Metinleri</TabsTrigger>
            </TabsList>
            <TabsContent value="calisanlar"><CalisanlarTab /></TabsContent>
            <TabsContent value="sebepler"><SebeplerTab /></TabsContent>
            <TabsContent value="etiketler"><EtiketlerTab /></TabsContent>
            <TabsContent value="diller"><DillerTab /></TabsContent>
            <TabsContent value="yetkili-telefonlar"><YetkiliTelefonlarTab /></TabsContent>
            <TabsContent value="kvkk"><KvkkMetinleriTab /></TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>
    </div>
  );
}
