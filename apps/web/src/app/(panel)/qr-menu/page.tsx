'use client';

/**
 * QR Menü — modül ana sayfası (hub) · /qr-menu
 * MODULE-STANDARD.md §1.18 · FRONTEND.md §6.D.1
 *
 * İskelet jeneriktir: nabız (stat kartları) tek istekte `GET /firma/moduller/qr/nabiz`
 * ile gelir, kısayollar manifest'ten türetilir, realtime olaylar nabzı tazeler.
 */

import { ModulNabizSayfasi } from '@/components/core/ModulNabizSayfasi';

export default function QrMenuAnaSayfa() {
  return <ModulNabizSayfasi modulId="qr" />;
}
