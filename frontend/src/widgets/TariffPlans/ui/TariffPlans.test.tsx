import { describe, expect, it } from 'vitest';
import { planSchema } from '@/models/payment/schema';
import { planFeatures } from './TariffPlans';

describe('device tracking tariff feature', () => {
  it.each([
    ['trial', false, 3],
    ['basic', false, 3],
    ['advanced', true, 15],
  ] as const)('parses and displays the server capability for %s', (plan, enabled, limit) => {
    const parsed = planSchema.parse({
      plan,
      name_ru: plan,
      price: '0',
      first_payment_price: '0',
      currency: 'RUB',
      duration_days: 30,
      tracked_products: limit,
      stores: 5,
      fuzzy_search: false,
      price_alerts: false,
      device_tracking: enabled,
      export_reports: false,
      support_ru: '—',
      featured: false,
      sort_order: 0,
    });
    const features = planFeatures(parsed);
    expect(features.includes('Уведомления о новых запчастях для выбранных устройств')).toBe(enabled);
    expect(features).toContain(
      enabled
        ? 'До 15 позиций суммарно (запчасти и устройства)'
        : 'Отслеживание цен (до 3 товаров)',
    );
  });
});
