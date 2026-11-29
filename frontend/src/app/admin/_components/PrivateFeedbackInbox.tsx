'use client';

import { useState } from 'react';
import { useMe } from '@/models/user';
import { useAdminPrivateFeedback, useAdminPrivateFeedbackItem } from '@/models/support';

export function PrivateFeedbackInbox() {
  const { data: me } = useMe();
  const isAdmin = me?.is_admin === true;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const list = useAdminPrivateFeedback(me?.id, isAdmin);
  const detail = useAdminPrivateFeedbackItem(me?.id, selectedId, isAdmin);

  if (!isAdmin) return null;

  return (
    <section>
      <h1 className="mb-2 text-3xl font-semibold text-slate">Закрытые отзывы</h1>
      <p className="mb-6 text-body-subtle">Их могут просматривать только администраторы.</p>
      <div className="grid min-h-[480px] grid-cols-[minmax(220px,0.8fr)_minmax(0,1.5fr)] overflow-hidden rounded-[24px] border border-border-light-subtle bg-ivory max-md:grid-cols-1">
        <nav aria-label="Список закрытых отзывов" className="max-h-[70vh] overflow-y-auto border-r border-border-light-subtle p-2 max-md:max-h-56 max-md:border-b max-md:border-r-0">
          {list.isLoading && <p className="p-3 text-sm text-body-muted">Загружаем отзывы…</p>}
          {list.isError && <p role="alert" className="p-3 text-sm text-clay">Не удалось загрузить отзывы.</p>}
          {!list.isError && list.data?.items.map((item) => (
            <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`mb-1 block w-full rounded-2xl px-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-slate ${selectedId === item.id ? 'bg-search-row' : 'hover:bg-ivory-elevated'}`}>
              <span className="block font-semibold text-body">{item.subject}</span>
              <span className="block text-xs text-body-muted">{item.user_name} · {item.user_email}</span>
              <time className="mt-1 block text-xs text-body-muted" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('ru-RU')}</time>
            </button>
          ))}
          {!list.isLoading && !list.isError && list.data?.items.length === 0 && <p className="p-3 text-sm text-body-muted">Отзывов пока нет.</p>}
        </nav>
        <article className="p-5">
          {!selectedId && <p className="text-sm text-body-muted">Выберите отзыв, чтобы прочитать его.</p>}
          {detail.isLoading && <p className="text-sm text-body-muted">Загружаем отзыв…</p>}
          {detail.isError && <p role="alert" className="text-sm text-clay">Не удалось открыть отзыв.</p>}
          {!detail.isError && detail.data && (
            <>
              <h2 className="mb-2 text-xl font-semibold text-slate">{detail.data.subject}</h2>
              <p className="mb-4 text-sm text-body-muted">{detail.data.user_name} · {detail.data.user_email}</p>
              <p className="whitespace-pre-wrap break-words text-body">{detail.data.message}</p>
              <time className="mt-6 block text-xs text-body-muted" dateTime={detail.data.created_at}>{new Date(detail.data.created_at).toLocaleString('ru-RU')}</time>
            </>
          )}
        </article>
      </div>
    </section>
  );
}
