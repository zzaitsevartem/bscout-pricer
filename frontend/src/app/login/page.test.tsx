import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import LoginPage from './page';

const state = vi.hoisted(() => ({
  mutate: vi.fn(), push: vi.fn(),
  error: null as { isAxiosError: boolean; response?: { status: number } } | null,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock('@/widgets/Header/ui/Header', () => ({ Header: () => null }));
vi.mock('@/shared/ui/PageTransition', () => ({
  PageTransition: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/models/auth', async (original) => ({
  ...(await original<object>()),
  useLogin: () => ({ mutate: state.mutate, isPending: false, error: state.error, isError: !!state.error }),
  useVkAuthorize: () => ({ isPending: false }),
}));

beforeEach(() => {
  state.error = null;
  window.sessionStorage.clear();
  vi.clearAllMocks();
});

it('keeps all credential controls disabled in server HTML and declares POST', () => {
  const html = new DOMParser().parseFromString(renderToStaticMarkup(<LoginPage />), 'text/html');
  expect(html.querySelector('form')?.method).toBe('post');
  expect(html.querySelector('#password')?.matches(':disabled')).toBe(true);
  expect(html.querySelector('button[type=submit]')?.matches(':disabled')).toBe(true);
});

it('submits valid credentials after hydration', async () => {
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText('Логин или email'), { target: { value: 'tester' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'test-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
  await waitFor(() => expect(state.mutate).toHaveBeenCalledWith(
    { identifier: 'tester', password: 'test-password' },
    expect.objectContaining({ onSuccess: expect.any(Function) }),
  ));
});

it('returns to a pending invitation after login', async () => {
  window.sessionStorage.setItem('bscout-pending-invitation', 'secret');
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText('Логин или email'), { target: { value: 'tester' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'test-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
  await waitFor(() => expect(state.mutate).toHaveBeenCalledOnce());
  state.mutate.mock.calls[0][1].onSuccess();
  expect(state.push).toHaveBeenCalledWith('/invite');
});

it('announces a network failure separately from bad credentials', () => {
  state.error = { isAxiosError: true };
  const { rerender } = render(<LoginPage />);
  expect(screen.getByRole('alert')).toHaveTextContent('Попробуйте ещё раз позже');

  state.error = { isAxiosError: true, response: { status: 401 } };
  rerender(<LoginPage />);
  expect(screen.getByRole('alert')).toHaveTextContent('Неверный логин или пароль');
});
