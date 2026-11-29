import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RegisterPage from './page';

const state = vi.hoisted(() => ({
  push: vi.fn(), mutate: vi.fn(), query: '', error: null as { isAxiosError: boolean } | null,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: state.push }),
  useSearchParams: () => new URLSearchParams(state.query),
}));
vi.mock('@/widgets/Header/ui/Header', () => ({ Header: () => null }));
vi.mock('@/shared/ui/PageTransition', () => ({
  PageTransition: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/models/payment', () => ({ usePlans: () => ({ data: [] }) }));
vi.mock('@/models/auth', async (original) => ({
  ...(await original<object>()),
  useRegister: () => ({
    mutate: state.mutate, isPending: false, error: state.error, isError: !!state.error,
  }),
}));

async function submit() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@example.com' } });
  fireEvent.change(screen.getByLabelText('Имя и фамилия'), { target: { value: 'Иван' } });
  fireEvent.change(screen.getByLabelText('Пароль', { exact: true }), {
    target: { value: 'long-password-123' },
  });
  fireEvent.change(screen.getByLabelText('Подтвердите пароль'), {
    target: { value: 'long-password-123' },
  });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Создать аккаунт' }));
  await waitFor(() => expect(state.mutate).toHaveBeenCalledOnce());
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  state.query = '';
  state.error = null;
});

it('renders a disabled POST form on the server', () => {
  const html = new DOMParser().parseFromString(renderToStaticMarkup(<RegisterPage />), 'text/html');
  expect(html.querySelector('form')?.method).toBe('post');
  expect(html.querySelector('#confirmPassword')?.matches(':disabled')).toBe(true);
  expect(html.querySelector('button[type=submit]')?.matches(':disabled')).toBe(true);
});

it('allows keyboard consent and exposes the password help and network error', async () => {
  state.error = { isAxiosError: true };
  render(<RegisterPage />);
  const consent = screen.getByRole('checkbox');
  consent.focus();
  await userEvent.keyboard(' ');
  expect(consent).toBeChecked();
  expect(screen.getByLabelText('Пароль', { exact: true })).toHaveAccessibleDescription(/12/);
  expect(screen.getByRole('alert')).toHaveTextContent('Попробуйте ещё раз позже');
});

describe('selected registration plan', () => {
  it.each(['basic', 'advanced'])('returns to checkout for %s only after success', async (plan) => {
    state.query = `plan=${plan}`;
    render(<RegisterPage />);
    await submit();
    expect(state.push).not.toHaveBeenCalled();
    const [body, options] = state.mutate.mock.calls[0];
    expect(body).not.toHaveProperty('plan');
    options.onSuccess();
    expect(state.push).toHaveBeenCalledWith(`/subscription?plan=${plan}`);
  });

  it.each(['', 'plan=trial', 'plan=admin', 'plan=https://evil.test', 'plan=ADVANCED'])(
    'rejects invalid plan %s',
    async (query) => {
      state.query = query;
      render(<RegisterPage />);
      await submit();
      state.mutate.mock.calls[0][1].onSuccess();
      expect(state.push).toHaveBeenCalledWith('/account');
    },
  );
});

it('includes the pending invite token in the registration body and returns to acceptance', async () => {
  window.sessionStorage.setItem('bscout-pending-invitation', 'secret');
  render(<RegisterPage />);
  await submit();
  const [body, options] = state.mutate.mock.calls[0];
  expect(body.invitation_token).toBe('secret');
  options.onSuccess();
  expect(state.push).toHaveBeenCalledWith('/invite');
});
