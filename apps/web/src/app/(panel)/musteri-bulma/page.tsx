'use client';

/**
 * Müşteri Bulma — modül ana sayfası (hub) · /musteri-bulma
 * MODULE-STANDARD.md §1.18
 *
 * Bu kök route eskiden "Yeni Arama" formuydu; hub kuralı gereği form
 * /musteri-bulma/yeni-arama'ya taşındı ve kök modülün nabzı oldu.
 */

import { ModulNabizSayfasi } from '@/components/core/ModulNabizSayfasi';

export default function MusteriBulmaAnaSayfa() {
  return <ModulNabizSayfasi modulId="musteri_bulma" />;
}
