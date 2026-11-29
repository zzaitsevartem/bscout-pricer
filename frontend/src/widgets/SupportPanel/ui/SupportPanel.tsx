'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useUnit } from 'effector-react';
import Link from 'next/link';
import { $isAuth } from '@/shared/config/store';
import { useMe } from '@/models/user';
import {
  useMySupportConversation,
  useSendPrivateFeedback,
  useSendSupportMessage,
} from '@/models/support';
import { privateFeedbackRequestSchema, supportMessageRequestSchema, type SupportMessage } from '@/models/support/schema';

const EMPTY_MESSAGES: SupportMessage[] = [];

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function errorText(error: unknown) {
  if (error && typeof error === 'object' && 'response' in error) {
    const detail = (error as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
    if (typeof detail === 'string') return detail;
  }
  return 'Не удалось отправить сообщение. Попробуйте ещё раз.';
}

export function SupportPanel({ betaActive }: { betaActive: boolean }) {
  const isAuth = useUnit($isAuth);
  const { data: me } = useMe({ enabled: isAuth });
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'chat' | 'feedback'>('chat');
  const [message, setMessage] = useState('');
  const [subject, setSubject] = useState('');
  const [feedback, setFeedback] = useState('');
  const [mounted, setMounted] = useState(false);
  const [liveMessage, setLiveMessage] = useState('');
  const [animatedMessageId, setAnimatedMessageId] = useState<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const followsLatestRef = useRef(true);
  const scrollAfterSendRef = useRef(false);
  const previousLastMessageIdRef = useRef<number | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conversation = useMySupportConversation(me?.id, isAuth && !!me && open && view === 'chat');
  const send = useSendSupportMessage(me?.id);
  const sendFeedback = useSendPrivateFeedback();
  const messages = conversation.data?.messages ?? EMPTY_MESSAGES;
  const busy = send.isPending;

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  useLayoutEffect(() => {
    panelRef.current?.toggleAttribute('inert', !open);
  }, [open, mounted]);

  useLayoutEffect(() => {
    if (open) closeButtonRef.current?.focus();
  }, [open]);

  const openPanel = useCallback(() => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    setLiveMessage('');
    setMounted(true);
    setOpen(true);
  }, []);

  const closePanel = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    const duration = prefersReducedMotion() ? 120 : 200;
    closeTimerRef.current = setTimeout(() => {
      setMounted(false);
      closeTimerRef.current = null;
    }, duration);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closePanel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closePanel, open]);

  useLayoutEffect(() => {
    const lastMessage = messages.at(-1);
    const lastMessageId = lastMessage?.id ?? null;
    const previousId = previousLastMessageIdRef.current;
    const hasNewMessage = previousId !== null && lastMessageId !== null && previousId !== lastMessageId;
    previousLastMessageIdRef.current = lastMessageId;

    if (hasNewMessage) {
      setAnimatedMessageId(lastMessageId);
      if (lastMessage?.sender_role === 'staff' || lastMessage?.sender_role === 'admin') {
        setLiveMessage('Новое сообщение от команды BScout.');
      }
    }

    const list = messageListRef.current;
    if (open && list && lastMessageId !== null && (followsLatestRef.current || scrollAfterSendRef.current)) {
      list.scrollTop = list.scrollHeight;
      followsLatestRef.current = true;
      scrollAfterSendRef.current = false;
    }
  }, [messages, open]);

  const submitMessage = (event: FormEvent) => {
    event.preventDefault();
    const parsed = supportMessageRequestSchema.safeParse({ message });
    if (!parsed.success) return;
    send.mutate(parsed.data, {
      onSuccess: () => {
        setMessage('');
        scrollAfterSendRef.current = true;
        setLiveMessage('Сообщение отправлено.');
      },
    });
  };

  const submitFeedback = (event: FormEvent) => {
    event.preventDefault();
    const parsed = privateFeedbackRequestSchema.safeParse({ subject, message: feedback });
    if (!parsed.success) return;
    sendFeedback.mutate(parsed.data, {
      onSuccess: () => {
        setSubject('');
        setFeedback('');
      },
    });
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 max-sm:bottom-3 max-sm:right-3">
      {mounted && (
        <section
          id="support-panel"
          ref={panelRef}
          aria-label="Поддержка BScout"
          aria-hidden={!open}
          data-open={open}
          className="support-panel mb-3 flex h-[min(620px,calc(100dvh-6rem))] w-[min(380px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[24px] border border-border-light-subtle bg-ivory shadow-lg"
        >
          <header className="flex items-center justify-between gap-3 border-b border-border-light-subtle px-5 py-4">
            <div>
              <h2 className="m-0 text-lg font-semibold text-slate">Поддержка</h2>
              <p className="m-0 text-sm text-body-muted">
                {isAuth ? 'Сообщения доступны только вам и команде' : 'Войдите, чтобы написать команде поддержки'}
              </p>
            </div>
            <button ref={closeButtonRef} type="button" className="btn-icon h-9 w-9" aria-label="Закрыть поддержку" onClick={closePanel}>×</button>
          </header>
          <div className="flex gap-2 border-b border-border-light-subtle px-4 py-3">
            <button type="button" className={view === 'chat' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setView('chat')}>Чат</button>
            {betaActive && <button type="button" className={view === 'feedback' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setView('feedback')}>Закрытый отзыв</button>}
          </div>

          {!isAuth ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
              <p className="m-0 text-sm text-body">Войдите в аккаунт, чтобы написать команде поддержки.</p>
              <Link href="/login?from=support" className="btn-primary w-full">Войти для поддержки</Link>
            </div>
          ) : view !== 'feedback' || !betaActive ? (
            <>
              <div
                ref={messageListRef}
                className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain scroll-smooth p-4"
                aria-label="Сообщения поддержки"
                onScroll={(event) => {
                  const list = event.currentTarget;
                  followsLatestRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
                }}
              >
                {conversation.isLoading && <p className="text-sm text-body-muted">Загружаем переписку…</p>}
                {conversation.isError && <p role="alert" className="text-sm text-clay">Чат временно недоступен. Попробуйте позже.</p>}
                {!conversation.isLoading && !conversation.isError && messages.length === 0 && (
                  <p className="rounded-2xl bg-ivory-elevated p-3 text-sm text-body">Напишите команде поддержки — ответ появится здесь.</p>
                )}
                {!conversation.isError && messages.map((item) => (
                  <article key={item.id} className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${item.id === animatedMessageId ? 'animate-support-message-in' : ''} ${item.sender_role === 'staff' || item.sender_role === 'admin' ? 'bg-ivory-elevated text-body' : 'ml-auto bg-status-success text-status-success-text'}`}>
                    <p className="mb-1 text-xs font-semibold">{item.sender_role === 'staff' || item.sender_role === 'admin' ? 'Команда BScout' : 'Вы'}</p>
                    <p className="m-0">{item.body}</p>
                    <time className="mt-1 block text-right text-[11px] opacity-70" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('ru-RU')}</time>
                  </article>
                ))}
              </div>
              <form onSubmit={submitMessage} className="shrink-0 border-t border-border-light-subtle p-3">
                {send.isError && <p role="alert" className="mb-2 text-sm text-clay">{errorText(send.error)}</p>}
                <label className="sr-only" htmlFor="support-message">Сообщение команде поддержки</label>
                <textarea id="support-message" value={message} onChange={(event) => setMessage(event.target.value)} rows={2} maxLength={5000} placeholder="Напишите сообщение…" className="block w-full resize-none rounded-2xl border border-border-input bg-ivory px-3 py-2 text-sm text-body focus-visible:outline-2 focus-visible:outline-slate" />
                <button type="submit" disabled={busy || !conversation.data || conversation.isError || !message.trim()} className="btn-primary btn-sm mt-2 w-full disabled:opacity-50">{busy ? 'Отправляем…' : 'Отправить'}</button>
              </form>
            </>
          ) : (
            <form onSubmit={submitFeedback} className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
              <p className="m-0 text-sm text-body">Отзыв увидит только команда BScout. История отзывов недоступна другим участникам.</p>
              <label className="grid gap-1 text-sm font-medium text-body">Тема
                <input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={200} required className="rounded-full border border-border-input bg-ivory px-3 py-2 text-sm font-normal" />
              </label>
              <label className="grid flex-1 content-start gap-1 text-sm font-medium text-body">Отзыв
                <textarea value={feedback} onChange={(event) => setFeedback(event.target.value)} maxLength={5000} rows={7} required className="min-h-32 resize-y rounded-2xl border border-border-input bg-ivory px-3 py-2 text-sm font-normal" />
              </label>
              {sendFeedback.isSuccess && <p role="status" className="m-0 text-sm text-status-success-text">Отзыв отправлен команде.</p>}
              {sendFeedback.isError && <p role="alert" className="m-0 text-sm text-clay">{errorText(sendFeedback.error)}</p>}
              <button type="submit" disabled={sendFeedback.isPending || !subject.trim() || !feedback.trim()} className="btn-primary w-full disabled:opacity-50">{sendFeedback.isPending ? 'Отправляем…' : 'Отправить отзыв'}</button>
            </form>
          )}
          <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">{liveMessage}</p>
        </section>
      )}
      <button ref={triggerRef} type="button" className="btn-primary ml-auto flex shadow-lg" aria-expanded={open} aria-controls={mounted ? 'support-panel' : undefined} onClick={() => {
        if (open) closePanel();
        else openPanel();
      }}>
        {open ? 'Скрыть поддержку' : 'Поддержка'}
      </button>
    </div>
  );
}
