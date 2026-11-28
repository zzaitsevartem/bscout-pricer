import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { type ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { authApi } from './service';
import { useLogin } from './hooks';

vi.mock('./service', () => ({
  authApi: {
    login: vi.fn(),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

it('clears private chat and feedback cache when login replaces the session', async () => {
  vi.mocked(authApi.login).mockResolvedValue({
    data: { access_token: 'new-access', refresh_token: 'new-refresh' },
  } as never);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['support', 'mine', 12], { messages: ['old participant chat'] });
  queryClient.setQueryData(['admin', 'support', 7], { items: ['old staff inbox'] });
  queryClient.setQueryData(['admin', 'private-feedback', 7], { items: ['old private feedback'] });
  queryClient.setQueryData(['catalog', 'public'], { items: ['public catalog'] });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useLogin(), { wrapper });

  await act(async () => {
    await result.current.mutateAsync({ identifier: 'new@example.com', password: 'password' });
  });

  await waitFor(() => {
    expect(queryClient.getQueryData(['support', 'mine', 12])).toBeUndefined();
    expect(queryClient.getQueryData(['admin', 'support', 7])).toBeUndefined();
    expect(queryClient.getQueryData(['admin', 'private-feedback', 7])).toBeUndefined();
  });
  expect(queryClient.getQueryData(['catalog', 'public'])).toEqual({ items: ['public catalog'] });
  queryClient.clear();
});
