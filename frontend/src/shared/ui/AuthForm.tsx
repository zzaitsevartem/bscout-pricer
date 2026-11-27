'use client';

import { useSyncExternalStore, type FormEventHandler, type ReactNode } from 'react';

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function AuthForm({
  children,
  onSubmit,
}: {
  children: ReactNode;
  onSubmit: FormEventHandler<HTMLFormElement>;
}) {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);

  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <fieldset disabled={!hydrated}>{children}</fieldset>
      <noscript>Для отправки формы включите JavaScript.</noscript>
    </form>
  );
}
