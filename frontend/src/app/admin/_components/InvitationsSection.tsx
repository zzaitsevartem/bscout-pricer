'use client';

import { useMemo, useState } from 'react';
import {
  useBetaInvitations,
  useCreateBetaInvitation,
  useReissueBetaInvitation,
  useRevokeBetaAccess,
  useRevokeBetaInvitation,
  useUpdateBetaCampaign,
  useUpdateBetaIssuancePaused,
  type BetaInvitation,
  type BetaInvitationCreated,
} from '@/models/admin';
import { apiErrorMessage } from '@/shared/lib/api-error-message';
import { BADGE_BASE, BADGE_DEFAULT, BADGE_DANGER, BADGE_SUCCESS, BADGE_WARNING, TABLE, TABLE_HEAD_ROW, TABLE_TD, TABLE_TH, TABLE_WRAPPER } from './lib';

function utcInputValue(value: string | null | undefined): string {
  return value ? new Date(value).toISOString().slice(0, 16) : '';
}

function utcIso(value: string): string {
  return new Date(`${value}:00Z`).toISOString();
}

function defaultExpiry(): string {
  return utcInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString());
}

function statusLabel(status: BetaInvitation['status']): string {
  return {
    pending: 'Ожидает принятия',
    expired: 'Истекла',
    accepted: 'Принята',
    access_revoked: 'Доступ отозван',
    revoked: 'Ссылка отозвана',
  }[status];
}

function statusClass(status: BetaInvitation['status']): string {
  if (status === 'accepted') return BADGE_SUCCESS;
  if (status === 'access_revoked' || status === 'revoked') return BADGE_DANGER;
  if (status === 'expired') return BADGE_WARNING;
  return BADGE_DEFAULT;
}

function formatUtc(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function InvitationsSection() {
  const query = useBetaInvitations();
  const create = useCreateBetaInvitation();
  const updateCampaign = useUpdateBetaCampaign();
  const updateIssuance = useUpdateBetaIssuancePaused();
  const revoke = useRevokeBetaInvitation();
  const reissue = useReissueBetaInvitation();
  const revokeAccess = useRevokeBetaAccess();
  const [email, setEmail] = useState('');
  const [inviteExpiry, setInviteExpiry] = useState(defaultExpiry);
  const [betaExpiry, setBetaExpiry] = useState('');
  const [reissueTarget, setReissueTarget] = useState<number | null>(null);
  const [reissueExpiry, setReissueExpiry] = useState(defaultExpiry);
  const [createdLink, setCreatedLink] = useState<BetaInvitationCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const data = query.data;
  const mutationError = create.error || updateCampaign.error || updateIssuance.error || revoke.error || reissue.error || revokeAccess.error;
  const busy = create.isPending || updateCampaign.isPending || updateIssuance.isPending || revoke.isPending || reissue.isPending || revokeAccess.isPending;
  const acceptedPercent = useMemo(() => data?.capacity ? Math.min(100, (data.accepted_count / data.capacity) * 100) : 0, [data?.accepted_count, data?.capacity]);

  function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inviteExpiry) return;
    setCreatedLink(null);
    create.mutate({ email: email.trim(), link_expires_at: utcIso(inviteExpiry) }, {
      onSuccess: (result) => { setCreatedLink(result); setCopied(false); setEmail(''); },
    });
  }

  function submitCampaign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateCampaign.mutate({ beta_ends_at: betaExpiry ? utcIso(betaExpiry) : null });
  }

  function toggleIssuance(issuancePaused: boolean) {
    updateIssuance.mutate({ issuance_paused: !issuancePaused });
  }

  async function copyInvite() {
    if (!createdLink) return;
    await navigator.clipboard.writeText(createdLink.invite_url);
    setCopied(true);
  }

  if (query.isLoading) return <p className="text-body-subtle">Загружаем места и приглашения…</p>;
  if (query.isError || !data) return <div role="alert" className="rounded-2xl border border-status-danger-border bg-status-danger p-5 text-status-danger-text">Не удалось загрузить кампанию. {apiErrorMessage(query.error, 'Попробуйте обновить страницу.')}</div>;

  return (
    <section>
      <header className="mb-8">
        <h1 className="mb-1 text-[40px] font-semibold text-slate max-sm:text-[32px]">Приглашения</h1>
        <p className="mb-0 text-base text-body-subtle">Учёт персональных ссылок и 400 мест закрытой беты</p>
      </header>

      {mutationError && <p role="alert" className="mb-5 rounded-xl border border-status-danger-border bg-status-danger p-4 text-status-danger-text">Не удалось выполнить действие. {apiErrorMessage(mutationError, 'Попробуйте ещё раз.')}</p>}

      <div className="mb-8 grid gap-4 md:grid-cols-3">
        <article className="rounded-2xl border border-border-light bg-ivory p-5">
          <p className="mb-1 text-sm text-body-subtle">Занято мест</p>
          <p className="mb-0 text-3xl font-semibold text-slate">{data.accepted_count} <span className="text-lg font-normal text-body-subtle">/ {data.capacity}</span></p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-search-row" role="progressbar" aria-label="Занятые места" aria-valuemin={0} aria-valuemax={data.capacity} aria-valuenow={data.accepted_count}><div className="h-full bg-olive" style={{ width: `${acceptedPercent}%` }} /></div>
        </article>
        <article className="rounded-2xl border border-border-light bg-ivory p-5">
          <p className="mb-1 text-sm text-body-subtle">Осталось мест</p>
          <p className="mb-0 text-3xl font-semibold text-slate">{data.remaining_count}</p>
        </article>
        <article className="rounded-2xl border border-border-light bg-ivory p-5">
          <p className="mb-1 text-sm text-body-subtle">Окончание беты</p>
          <p className="mb-0 text-lg font-semibold text-slate">{formatUtc(data.beta_ends_at)}</p>
        </article>
      </div>

      <form onSubmit={submitCampaign} className="mb-8 rounded-2xl border border-border-light bg-ivory p-5">
        <h2 className="mb-4 text-xl font-semibold text-slate">Срок кампании</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm text-body-subtle">Бета заканчивается (UTC)
            <input type="datetime-local" value={betaExpiry || utcInputValue(data.beta_ends_at)} onChange={(event) => setBetaExpiry(event.target.value)} className="min-h-11 rounded-xl border border-border-input bg-ivory px-3 text-slate focus-visible:outline-2 focus-visible:outline-slate" />
          </label>
          <button type="submit" disabled={busy} className="btn-secondary btn-sm min-h-11 disabled:opacity-60">Сохранить срок</button>
        </div>
        <p className="mt-2 mb-0 text-sm text-body-muted">Срок кампании действует отдельно от срока каждой ссылки.</p>
      </form>

      <section aria-label="Выдача приглашений" className={`mb-8 rounded-2xl border p-5 ${data.issuance_paused ? 'border-status-warning-border bg-status-warning text-status-warning-text' : 'border-border-light bg-ivory'}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="mb-1 text-xl font-semibold text-slate">Выдача приглашений: {data.issuance_paused ? 'приостановлена' : 'активна'}</h2>
            <p className="mb-0 text-sm text-body-subtle">{data.issuance_paused ? 'Новые ссылки нельзя выпускать. Уже отправленные ссылки и выданный доступ продолжают работать.' : 'Пауза остановит выпуск новых ссылок, но не затронет уже отправленные ссылки и выданный доступ.'}</p>
          </div>
          <button type="button" onClick={() => toggleIssuance(data.issuance_paused)} disabled={busy} className="btn-secondary btn-sm min-h-11 disabled:opacity-60">{updateIssuance.isPending ? 'Сохраняем…' : data.issuance_paused ? 'Возобновить выдачу' : 'Приостановить выдачу'}</button>
        </div>
      </section>

      <form onSubmit={submitCreate} className="mb-8 rounded-2xl border border-border-light bg-ivory p-5">
        <h2 className="mb-4 text-xl font-semibold text-slate">Выпустить персональную ссылку</h2>
        <div className="grid gap-4 md:grid-cols-[minmax(220px,1fr)_minmax(220px,1fr)_auto] md:items-end">
          <label className="grid gap-1 text-sm text-body-subtle">Email получателя
            <input type="email" required autoComplete="off" disabled={data.issuance_paused} value={email} onChange={(event) => setEmail(event.target.value)} className="min-h-11 rounded-xl border border-border-input bg-ivory px-3 text-slate focus-visible:outline-2 focus-visible:outline-slate disabled:opacity-60" />
          </label>
          <label className="grid gap-1 text-sm text-body-subtle">Ссылка действует до (UTC)
            <input type="datetime-local" required disabled={data.issuance_paused} value={inviteExpiry} onChange={(event) => setInviteExpiry(event.target.value)} className="min-h-11 rounded-xl border border-border-input bg-ivory px-3 text-slate focus-visible:outline-2 focus-visible:outline-slate disabled:opacity-60" />
          </label>
          <button type="submit" disabled={busy || data.remaining_count <= 0 || data.issuance_paused} className="btn-primary btn-sm min-h-11 disabled:opacity-60">{create.isPending ? 'Выпускаем…' : 'Выпустить'}</button>
        </div>
        <p className="mt-2 mb-0 text-sm text-body-muted">{data.issuance_paused ? 'Приостановлена выдача новых ссылок. Существующие приглашения и доступ остаются действующими.' : 'Открытие ссылки не занимает место. Место учитывается при успешном принятии приглашения.'}</p>
        {createdLink && <div role="status" className="mt-5 rounded-xl border border-status-success-border bg-status-success p-4 text-status-success-text">
          <p className="mb-2 font-semibold">Ссылка выпущена для {createdLink.email}. Отправьте её получателю вручную.</p>
          <div className="flex flex-wrap items-center gap-3"><input aria-label="Персональная ссылка" readOnly value={createdLink.invite_url} className="min-h-11 min-w-0 flex-1 rounded-xl border border-status-success-border bg-ivory px-3 text-sm text-slate" /><button type="button" onClick={copyInvite} className="btn-secondary btn-sm min-h-11">{copied ? 'Скопировано' : 'Скопировать ссылку'}</button></div>
          <p className="mt-2 mb-0 text-sm">Секрет показан только в ответе на выпуск. Сохраните ссылку сейчас.</p>
        </div>}
      </form>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="mb-1 text-xl font-semibold text-slate">Состояние приглашённых мест</h2><p className="mb-0 text-sm text-body-subtle">{data.invitations.length} адресатов · все сроки показаны в UTC</p></div>
        <button type="button" onClick={() => query.refetch()} disabled={query.isFetching} className="btn-secondary btn-sm min-h-11">{query.isFetching ? 'Обновляем…' : 'Обновить список'}</button>
      </div>
      <div className={TABLE_WRAPPER}>
        <table className={TABLE}>
          <thead><tr className={TABLE_HEAD_ROW}><th className={TABLE_TH}>Email</th><th className={TABLE_TH}>Статус места</th><th className={TABLE_TH}>Ссылка до (UTC)</th><th className={TABLE_TH}>Принято (UTC)</th><th className={TABLE_TH}>Действия</th></tr></thead>
          <tbody>{data.invitations.length === 0 ? <tr><td colSpan={5} className={`${TABLE_TD} text-center text-body-subtle`}>Приглашений пока нет</td></tr> : data.invitations.map((invitation) => <InvitationRow key={invitation.id} invitation={invitation} busy={busy} issuancePaused={data.issuance_paused} onRevoke={() => revoke.mutate(invitation.id)} onRevokeAccess={() => revokeAccess.mutate(invitation.id)} onReissue={(expiry) => reissue.mutate({ id: invitation.id, data: { link_expires_at: utcIso(expiry) } }, { onSuccess: (result) => { setCreatedLink(result); setCopied(false); setReissueTarget(null); window.scrollTo({ top: 0, behavior: 'smooth' }); } })} reissueTarget={reissueTarget} setReissueTarget={setReissueTarget} reissueExpiry={reissueExpiry} setReissueExpiry={setReissueExpiry} />)}</tbody>
        </table>
      </div>
    </section>
  );
}

function InvitationRow({ invitation, busy, issuancePaused, onRevoke, onRevokeAccess, onReissue, reissueTarget, setReissueTarget, reissueExpiry, setReissueExpiry }: {
  invitation: BetaInvitation; busy: boolean; issuancePaused: boolean; onRevoke: () => void; onRevokeAccess: () => void; onReissue: (expiry: string) => void; reissueTarget: number | null; setReissueTarget: (id: number | null) => void; reissueExpiry: string; setReissueExpiry: (value: string) => void;
}) {
  const canRevoke = invitation.status === 'pending';
  const canReissue = !issuancePaused && (invitation.status === 'pending' || invitation.status === 'expired' || invitation.status === 'revoked');
  return <>
    <tr><td className={TABLE_TD}>{invitation.email}</td><td className={TABLE_TD}><span className={`${BADGE_BASE} ${statusClass(invitation.status)}`}>{statusLabel(invitation.status)}</span></td><td className={TABLE_TD}>{formatUtc(invitation.link_expires_at)}</td><td className={TABLE_TD}>{formatUtc(invitation.accepted_at)}</td><td className={TABLE_TD}><div className="flex flex-wrap gap-2">{canRevoke && <button type="button" disabled={busy} onClick={onRevoke} className="btn-secondary btn-sm">Отозвать ссылку</button>}{canReissue && <button type="button" disabled={busy} onClick={() => { setReissueTarget(reissueTarget === invitation.id ? null : invitation.id); setReissueExpiry(defaultExpiry()); }} className="btn-secondary btn-sm">Перевыпустить</button>}{invitation.status === 'accepted' && <button type="button" disabled={busy} onClick={onRevokeAccess} className="btn-danger btn-sm">Отозвать доступ</button>}</div></td></tr>
    {!issuancePaused && reissueTarget === invitation.id && <tr><td colSpan={5} className={`${TABLE_TD} bg-search-row`}><form onSubmit={(event) => { event.preventDefault(); onReissue(reissueExpiry); }} className="flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm text-body-subtle">Новый срок ссылки (UTC)<input type="datetime-local" required value={reissueExpiry} onChange={(event) => setReissueExpiry(event.target.value)} className="min-h-11 rounded-xl border border-border-input bg-ivory px-3 text-slate focus-visible:outline-2 focus-visible:outline-slate" /></label><button type="submit" disabled={busy} className="btn-primary btn-sm min-h-11">Выпустить новую ссылку</button><button type="button" onClick={() => setReissueTarget(null)} className="btn-ghost btn-sm min-h-11">Отмена</button><span className="text-sm text-body-subtle">Старый секрет станет недействительным; место сохранится.</span></form></td></tr>}
  </>;
}
