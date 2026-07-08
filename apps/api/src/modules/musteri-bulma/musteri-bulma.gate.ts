/**
 * MusteriBulmaGate — dışa açılan TEK yüzey (MODULE-STANDARD §1.6, §3.4).
 * Şu an başka bir modülün Müşteri Bulma verisine ihtiyacı yok — kapı boş
 * bırakılmıştır (manifest kapi:[] ile tutarlı). İhtiyaç doğduğunda yalnız
 * buraya eklenir; iç servis/repo detayına dışarıdan bağımlılık kurulmaz.
 */
import { Injectable } from "@nestjs/common";

@Injectable()
export class MusteriBulmaGate {}
