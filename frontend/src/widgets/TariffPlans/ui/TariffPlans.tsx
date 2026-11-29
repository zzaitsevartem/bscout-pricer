'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CircleQuestionMark } from '@/shared/ui/IconSVG';
import { usePlans } from '@/models/payment';
import type { PlanResponse } from '@/models/payment';
import type { Plan } from '@/models/user';
import { formatTariffAmount } from '@/shared/lib/format';

export const PLAN_USE_CASE: Record<Plan, string> = {
  trial: 'Познакомьтесь с поиском и сравнением цен бесплатно.',
  basic: 'Для разовых покупок и сравнения цен на нужные запчасти.',
  advanced: 'Для регулярных закупок и мониторинга запчастей по моделям устройств.',
};

function formatDays(days: number): string {
  const tail = days % 10;
  const teen = days % 100;
  if (teen >= 11 && teen <= 14) {
    return `${days} дней`;
  }
  if (tail === 1) {
    return `${days} день`;
  }
  if (tail >= 2 && tail <= 4) {
    return `${days} дня`;
  }
  return `${days} дней`;
}

export function planFeatures(plan: PlanResponse): string[] {
  const features = [
    plan.deviceTracking
      ? `До ${plan.trackedProducts} позиций суммарно (запчасти и устройства)`
      : `Отслеживание цен (до ${plan.trackedProducts} товаров)`,
    `Сравнение цен в ${plan.stores} магазинах`,
  ];
  if (plan.fuzzySearch) {
    features.push('Поиск запчастей с опечатками');
  }
  if (plan.priceAlerts) {
    features.push('Уведомления о снижении цен');
  }
  if (plan.deviceTracking) {
    features.push('Уведомления о новых запчастях для выбранных устройств');
  }
  if (plan.exportReports) {
    features.push('Экспорт отчётов PDF/CSV');
  }
  return features;
}

function planTooltip(plan: PlanResponse): string[] {
  const items = [...planFeatures(plan)];
  if (!plan.priceAlerts) {
    items.push('Без уведомлений о снижении цен');
  }
  if (!plan.deviceTracking) {
    items.push('Без отслеживания новых запчастей устройств');
  }
  if (!plan.exportReports) {
    items.push('Без экспорта отчётов');
  }
  items.push(
    plan.price === 0
      ? `${formatDays(plan.durationDays)} бесплатного доступа`
      : `Период оплаты — ${formatDays(plan.durationDays)}`,
  );
  return items;
}

interface TariffPlansProps {
  action?: 'register' | 'subscription';
  onSelect?: (plan: Plan) => void;
  selectedPlan?: string;
  subscribing?: boolean;
}

export const TariffPlans: React.FC<TariffPlansProps> = ({
  action = 'register',
  onSelect,
  selectedPlan,
  subscribing = false,
}) => {
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);
  const plans = usePlans();

  const handleTooltipToggle = (name: string) => {
    setActiveTooltip((prev) => (prev === name ? null : name));
  };

  const trial = plans.data?.find((plan) => plan.plan === 'trial');
  const ordered = plans.data ? [...plans.data].sort((a, b) => a.sortOrder - b.sortOrder) : [];

  return (
    <div>
      {plans.isLoading && (
        <p className="text-center text-[15px] text-body-subtle">Загружаем тарифы…</p>
      )}

      {plans.isError && (
        <p className="text-center text-[15px] text-body-subtle">
          Не удалось загрузить тарифы.{' '}
          <Link href="/tariffs" className="text-slate font-medium no-underline hover:underline">
            Открыть страницу тарифов
          </Link>
        </p>
      )}

      {ordered.length > 0 && (
        <div className="grid grid-cols-3 gap-6 max-lg:grid-cols-1 max-lg:max-w-[480px] max-lg:mx-auto">
          {ordered.map((plan) => {
            const isAdvanced = plan.featured;
            const isFree = plan.price === 0;
            const href =
              action === 'subscription'
                ? '/subscription'
                : plan.plan === 'trial'
                  ? '/register'
                  : `/register?plan=${plan.plan}`;

            return (
              <div
                key={plan.plan}
                className={`relative rounded-[24px] flex flex-col ${
                  isAdvanced
                    ? 'bg-slate text-ivory p-[31px]'
                    : 'bg-ivory-elevated p-[31px]'
                }`}
              >
                <div className="absolute top-[24px] right-[24px] z-10">
                  <div className="relative tooltip-trigger">
                    <button
                      type="button"
                      className={`p-1 rounded-full transition-colors cursor-pointer ${
                        isAdvanced ? 'text-ivory/50 hover:text-ivory' : 'text-body-muted hover:text-body'
                      }`}
                      onClick={() => handleTooltipToggle(plan.plan)}
                      aria-label={`Подробнее о тарифе ${plan.nameRu}`}
                    >
                      <CircleQuestionMark width={18} height={18} />
                    </button>

                    <div
                      className={`absolute right-0 top-full mt-2 w-[280px] p-3 rounded-xl text-[13px] leading-[1.5] shadow-lg border pointer-events-none opacity-0 tooltip-fade ${
                        activeTooltip === plan.plan ? '!opacity-100' : ''
                      } bg-ivory text-body border-border-light`}
                      role="tooltip"
                    >
                      <ul className="list-none m-0 p-0">
                        {planTooltip(plan).map((item) => (
                          <li key={item} className="py-[2px]">
                            — {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <span
                  className={`block font-montserrat text-[11px] uppercase tracking-[0.08em] mb-4 pb-3 border-b ${
                    isAdvanced ? 'text-ivory/60 border-ivory/15' : 'text-body-muted border-border-light'
                  }`}
                >
                  {plan.nameRu}
                </span>

                <p className={`mb-4 text-[15px] ${isAdvanced ? 'text-featured-copy' : 'text-body-subtle'}`}>
                  {PLAN_USE_CASE[plan.plan]}
                </p>

                <div
                  className={`text-[40px] font-bold leading-none mb-2 ${
                    isAdvanced ? 'text-ivory' : 'text-slate'
                  }`}
                >
                  {formatTariffAmount(plan.price)} ₽{' '}
                  <span className="text-base font-normal text-body-subtle">
                    / {formatDays(plan.durationDays)}
                  </span>
                </div>

                <span className="inline-block text-[13px] font-semibold text-green-discount mt-2">
                  {isFree
                    ? 'Бесплатно'
                    : plan.firstPaymentPrice < plan.price
                      ? `Первый платёж — ${formatTariffAmount(plan.firstPaymentPrice)} ₽ (−20%)`
                      : ''}
                </span>

                <ul className="my-6 flex-1">
                  {planFeatures(plan).map((feature) => (
                    <li
                      key={feature}
                      className={`flex items-start gap-3 py-[6px] text-[15px] ${
                        isAdvanced ? 'text-featured-copy' : 'text-body'
                      }`}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                        className="flex-shrink-0 mt-0.5"
                      >
                        <path
                          d="M13.5 4.5L6 12L2.5 8.5"
                          stroke="currentColor" className="text-olive"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      {feature}
                    </li>
                  ))}
                </ul>

                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(plan.plan)}
                    disabled={subscribing && selectedPlan === plan.plan}
                    className={`tariff-action block w-full text-center rounded-full py-3 text-[15px] font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                      isAdvanced
                        ? 'bg-ivory text-slate border border-ivory hover:bg-ivory-elevated'
                        : 'bg-transparent text-slate border border-slate hover:bg-ivory-elevated'
                    }`}
                  >
                    {selectedPlan === plan.plan && subscribing
                      ? 'Создаём платёж…'
                      : plan.price === 0
                        ? 'Подключить'
                        : `Оплатить ${plan.nameRu}`}
                  </button>
                ) : (
                  <Link
                    href={href}
                    className={`tariff-action block w-full text-center rounded-full py-3 text-[15px] font-medium no-underline transition-colors ${
                      isAdvanced
                        ? 'bg-ivory text-slate border border-ivory hover:bg-ivory-elevated'
                        : 'bg-transparent text-slate border border-slate hover:bg-ivory-elevated'
                    }`}
                  >
                    Выбрать {plan.nameRu}
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!plans.data && !plans.isLoading && !plans.isError && (
        <p className="text-center text-[15px] text-body-subtle">
          {trial
            ? `Попробуйте бесплатно в течение ${formatDays(trial.durationDays)}. Далее выберите тариф под свои задачи.`
            : 'Выберите тариф под свои задачи.'}
        </p>
      )}
    </div>
  );
};
