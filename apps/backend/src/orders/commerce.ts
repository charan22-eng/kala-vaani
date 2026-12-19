import { BadRequestException } from '@nestjs/common';
import { Pricing } from '@artisan/database';

export function offer(p?: Pricing | null) {
  if (!p?.promoCode || !p.promoPercent || !p.promoEnd || p.promoEnd <= new Date()) return null;
  return { code: p.promoCode, percent: p.promoPercent, ends: p.promoEnd };
}

export function unitPaise(p: Pricing, code?: string) {
  const base = Math.round(Number(p.aiRecommendedPrice) * 100);
  const promo = offer(p);
  if (!Number.isSafeInteger(base) || base < 1 || p.currency !== 'INR') throw new BadRequestException('Price unavailable');
  return code && promo?.code === code ? Math.max(1, Math.round(base * (100 - promo.percent) / 100)) : base;
}

export function indiaDay(now = Date.now()) {
  return new Date(new Date(now + 330 * 60000).toISOString().slice(0, 10));
}
