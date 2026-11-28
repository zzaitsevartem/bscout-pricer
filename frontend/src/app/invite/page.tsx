'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMe } from '@/models/user';
import { useAcceptBetaInvitation, usePreviewBetaInvitation, readPendingInvitation, savePendingInvitation, clearPendingInvitation } from '@/models/betaInvitation';
import { apiErrorMessage } from '@/shared/lib/api-error-message';
import { Header } from '@/widgets/Header/ui/Header';
import { PageTransition } from '@/shared/ui/PageTransition';

export default function InvitePage() {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [hasSession, setHasSession] = useState(false);
  const preview = usePreviewBetaInvitation();
  const accept = useAcceptBetaInvitation();
  const me = useMe({ enabled: hasSession });

  useEffect(() => {
    const fromFragment = window.location.hash.slice(1);
    if (fromFragment) {
      let secret = fromFragment;
      try { secret = decodeURIComponent(fromFragment); } catch { /* Use the fragment exactly as supplied. */ }
      savePendingInvitation(secret);
      window.history.replaceState(null, '', '/invite');
    }
    setToken(readPendingInvitation());
    setHasSession(Boolean(window.localStorage.getItem('access_token')));
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready && token) preview.mutate({ invitation_token: token });
    // Preview once per fragment/session token. Opening a link never accepts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, token]);

  const emailVerified = Boolean(me.data?.email_verified_at);
  const accepted = accept.isSuccess;

  useEffect(() => {
    if (accepted) {
      clearPendingInvitation();
      setToken(null);
    }
  }, [accepted]);

  return (
    <>
      <Header />
      <PageTransition className="flex min-h-[calc(100vh-64px)] items-center justify-center bg-ivory px-5 py-12">
        <main className="w-full max-w-[560px] rounded-[24px] border border-border-light bg-ivory p-10 text-center max-sm:p-6">
          <p className="mb-2 text-sm font-medium uppercase tracking-wide text-body-muted">Закрытая бета BScout</p>
          <h1 className="mb-3 text-[30px] font-semibold text-slate">Приглашение в бету</h1>
          {!ready || preview.isPending || (hasSession && me.isLoading) ? <p className="mb-0 text-body-subtle">Проверяем ссылку…</p> : null}
          {ready && !token && !accepted && <p role="alert" className="mb-0 text-body-subtle">Персональный код не найден. Откройте ссылку из приглашения, чтобы продолжить.</p>}
          {ready && token && preview.isError && <p role="alert" className="mb-0 text-status-danger-text">Не удалось проверить приглашение. {apiErrorMessage(preview.error, 'Попробуйте снова открыть ссылку.')}</p>}
          {ready && token && preview.isSuccess && !preview.data.valid && <p role="alert" className="mb-0 text-status-danger-text">Ссылка недействительна, отозвана или срок её действия закончился. Попросите оператора прислать новую.</p>}
          {ready && token && preview.isSuccess && preview.data.valid && !hasSession && <div className="mt-5">
            <p className="mb-6 text-body-subtle">Войдите в свой аккаунт или создайте его с email, на который адресовано приглашение. Открытие ссылки не расходует место.</p>
            <div className="flex flex-wrap justify-center gap-3"><Link href="/register" className="btn-primary btn-sm">Создать аккаунт</Link><Link href="/login" className="btn-secondary btn-sm">Войти</Link></div>
          </div>}
          {ready && token && preview.isSuccess && preview.data.valid && hasSession && me.data && !emailVerified && <div className="mt-5">
            <p className="mb-6 text-body-subtle">Сначала подтвердите email аккаунта. Вернитесь к этой вкладке после подтверждения или снова откройте исходную ссылку на том же устройстве.</p>
            <Link href="/account/settings" className="btn-primary btn-sm">Открыть настройки email</Link>
          </div>}
          {ready && token && preview.isSuccess && preview.data.valid && hasSession && emailVerified && !accepted && <div className="mt-5">
            <p className="mb-6 text-body-subtle">Приглашение закреплено за одним подтверждённым email. Примите его, войдя именно в подходящий аккаунт.</p>
            {accept.isError && <p role="alert" className="mb-4 text-status-danger-text">Не удалось принять приглашение. Проверьте, что подтверждённый email аккаунта совпадает с адресом приглашения. {apiErrorMessage(accept.error, 'Попробуйте ещё раз.')}</p>}
            <button type="button" disabled={accept.isPending} onClick={() => accept.mutate({ invitation_token: token })} className="btn-primary btn-sm disabled:opacity-60">{accept.isPending ? 'Принимаем…' : 'Принять приглашение'}</button>
          </div>}
          {accepted && <div role="status" className="mt-5">
            <p className="mb-6 text-status-success-text">Приглашение принято. Ваш доступ к бете закреплён за аккаунтом.</p>
            <Link href="/account" className="btn-primary btn-sm">Перейти в аккаунт</Link>
          </div>}
        </main>
      </PageTransition>
    </>
  );
}
