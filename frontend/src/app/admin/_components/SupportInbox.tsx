'use client';

import { useState, type FormEvent } from 'react';
import { useMe } from '@/models/user';
import {
  useAdminSupportConversation,
  useAdminSupportConversations,
  useReplyToSupportConversation,
} from '@/models/support';
import { supportMessageRequestSchema } from '@/models/support/schema';

export function SupportInbox() {
  const { data: me } = useMe();
  const isAdmin = me?.is_admin === true;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const list = useAdminSupportConversations(me?.id, isAdmin);
  const detail = useAdminSupportConversation(me?.id, selectedId, isAdmin);
  const reply = useReplyToSupportConversation(me?.id);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = supportMessageRequestSchema.safeParse({ message });
    if (!parsed.success || selectedId === null) return;
    reply.mutate({ id: selectedId, data: parsed.data }, { onSuccess: () => setMessage('') });
  };

  if (!isAdmin) return null;

  return (
    <section>
      <h1 className="mb-2 text-3xl font-semibold text-slate">Чаты поддержки</h1>
      <p className="mb-6 text-body-subtle">Переписки участников закрытой беты. Ответ появится в чате участника.</p>
      <div className="grid min-h-[520px] grid-cols-[minmax(220px,0.8fr)_minmax(0,1.5fr)] overflow-hidden rounded-[24px] border border-border-light-subtle bg-ivory max-md:grid-cols-1">
        <nav aria-label="Диалоги поддержки" className="max-h-[70vh] overflow-y-auto border-r border-border-light-subtle p-2 max-md:max-h-56 max-md:border-b max-md:border-r-0">
          {list.isLoading && <p className="p-3 text-sm text-body-muted">Загружаем диалоги…</p>}
          {list.isError && <p role="alert" className="p-3 text-sm text-clay">Не удалось загрузить диалоги.</p>}
          {!list.isError && list.data?.items.map((item) => (
            <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`mb-1 block w-full rounded-2xl px-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-slate ${selectedId === item.id ? 'bg-search-row' : 'hover:bg-ivory-elevated'}`}>
              <span className="block font-semibold text-body">{item.user_name}</span>
              <span className="block text-xs text-body-muted">{item.user_email}</span>
              <time className="mt-1 block text-xs text-body-muted" dateTime={item.updated_at}>{new Date(item.updated_at).toLocaleString('ru-RU')}</time>
            </button>
          ))}
          {!list.isLoading && !list.isError && list.data?.items.length === 0 && <p className="p-3 text-sm text-body-muted">Диалогов пока нет.</p>}
        </nav>
        <div className="flex min-h-[520px] flex-col">
          {!selectedId && <p className="m-auto p-6 text-sm text-body-muted">Выберите диалог, чтобы прочитать сообщения и ответить.</p>}
          {selectedId !== null && (
            <>
              <div className="border-b border-border-light-subtle px-5 py-4">
                <h2 className="m-0 font-semibold text-slate">{detail.data?.user_name ?? 'Диалог'}</h2>
                {detail.data?.user_email && <p className="m-0 text-sm text-body-muted">{detail.data.user_email}</p>}
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                {detail.isLoading && <p className="text-sm text-body-muted">Загружаем сообщения…</p>}
                {detail.isError && <p role="alert" className="text-sm text-clay">Не удалось открыть диалог.</p>}
                {!detail.isError && detail.data?.messages.map((item) => (
                  <article key={item.id} className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${item.sender_role === 'staff' ? 'ml-auto bg-status-success text-status-success-text' : 'bg-ivory-elevated text-body'}`}>
                    <p className="mb-1 text-xs font-semibold">{item.sender_role === 'staff' ? 'Команда BScout' : detail.data?.user_name}</p>
                    <p className="m-0">{item.body}</p>
                    <time className="mt-1 block text-right text-[11px] opacity-70" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('ru-RU')}</time>
                  </article>
                ))}
              </div>
              <form onSubmit={submit} className="border-t border-border-light-subtle p-3">
                {reply.isError && <p role="alert" className="text-sm text-clay">Не удалось отправить ответ.</p>}
                <label className="sr-only" htmlFor="admin-support-reply">Ответ участнику</label>
                <textarea id="admin-support-reply" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={5000} rows={2} placeholder="Ответ участнику…" className="block w-full resize-none rounded-2xl border border-border-input bg-ivory px-3 py-2 text-sm text-body" />
                <button type="submit" disabled={reply.isPending || !message.trim()} className="btn-primary btn-sm mt-2 w-full disabled:opacity-50">{reply.isPending ? 'Отправляем…' : 'Ответить'}</button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
