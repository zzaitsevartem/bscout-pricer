'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import { authApi, VK_LINK_STATE_KEY } from '@/models/auth/service';
import { apiErrorMessage } from '@/shared/lib/api-error-message';
import { AuthForm } from '@/shared/ui/AuthForm';

const statusKey = ['user', 'vk-link'];

export function VkIdentitySection({ verified }: { verified: boolean }) {
  const [password, setPassword] = useState('');
  const queryClient = useQueryClient();
  const link = useQuery({ queryKey: statusKey, queryFn: authApi.vkLinkStatus });
  const authorize = useMutation({
    mutationFn: authApi.vkLinkAuthorize,
    onSuccess: ({ data }) => {
      sessionStorage.setItem(VK_LINK_STATE_KEY, data.state);
      window.location.assign(data.authorize_url);
    },
  });
  const unlink = useMutation({
    mutationFn: authApi.vkUnlink,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: statusKey }),
  });
  const error = authorize.error ?? unlink.error;

  return (
    <section className="rounded-[24px] p-[31px] bg-ivory-elevated">
      <h3 className="text-xl font-semibold text-slate mb-3">Вход через ВКонтакте</h3>
      {link.isPending && <p>Проверяем привязку…</p>}
      {link.isError && <p role="alert">Не удалось загрузить статус привязки.</p>}
      {error && <p role="alert">{apiErrorMessage(error, 'Не удалось изменить привязку.')}</p>}
      {link.data?.data.linked ? (
        <>
          <p>ВКонтакте привязан.</p>
          <button type="button" disabled={unlink.isPending} onClick={() => unlink.mutate()}
            className="btn-secondary btn-sm">
            Отключить ВКонтакте
          </button>
          <p className="mt-2">Если у вас нет пароля, <Link href="/reset-password">задайте его через почту</Link>.</p>
        </>
      ) : link.isSuccess && (
        verified ? (
          <AuthForm onSubmit={(event) => {
            event.preventDefault();
            if (!password || authorize.isPending) return;
            authorize.mutate(password);
            setPassword('');
          }}>
            <label htmlFor="vk-current-password">Текущий пароль</label>
            <input id="vk-current-password" type="password" autoComplete="off"
              className="block w-full rounded-full px-3 py-[10px] bg-ivory border border-border-input my-2"
              value={password} onChange={(event) => setPassword(event.target.value)} />
            <button type="submit" disabled={!password || authorize.isPending} className="btn-primary btn-sm">
              Привязать ВКонтакте
            </button>
          </AuthForm>
        ) : <p>Подтвердите электронную почту для привязки ВКонтакте.</p>
      )}
    </section>
  );
}
