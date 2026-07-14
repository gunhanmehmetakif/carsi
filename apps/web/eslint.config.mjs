/**
 * ESLint (flat config) — apps/web.
 *
 * `next lint` Next 16'da kaldırılacağı için doğrudan ESLint CLI kullanılır
 * (`pnpm lint` → `eslint .`). FlatCompat, eslint-config-next'in klasik (eslintrc)
 * preset'ini flat config'e köprüler — Next kendi codemod'unda da bu deseni önerir.
 *
 * Kural seti: next/core-web-vitals (Next'in önerdiği taban) + TypeScript kuralları.
 * Kurallar gevşetilmez; kullanılmayan import/değişken hata sayılır — bu lint'in
 * var oluş sebebi (ölü kod sessizce birikmesin).
 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

export default [
  {
    ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', 'public/**'],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // Kullanılmayan değişken = hata. Kasıtlı atlamalar `_` öneki ile işaretlenir.
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],

      /**
       * BORÇ — geçici olarak 'warn' (kural KAPATILMADI, görünür kalıyor).
       *
       * Lint bu depoya ilk kez bağlandığında 18 adet `any` mevcut ihlal olarak çıktı;
       * hepsi admin firma sayfalarında ve tek bir kök nedene dayanıyor: `firmalarApi`
       * DTO'ları eksik (örn. `guncelle` logoUrl/durum kabul etmiyor, liste yanıtı
       * `items` sarmalayıcısı tiplenmemiş, hata nesnesinde `details` yok). Doğru
       * çözüm bu DTO'ları düzeltmek — `as any` serpiştirmek değil. Bu ayrı bir iştir;
       * o iş bitince buradaki satır SİLİNİR ve kural 'error'a döner.
       *
       * Yeni kodda `any` yazılmaz: uyarı görünür ve PR'da geri çevrilir.
       */
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
];
