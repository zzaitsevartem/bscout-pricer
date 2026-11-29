import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import InvitePage from './page';

const invite = vi.hoisted(() => ({ preview: vi.fn(), accept: vi.fn(), me: { data: null as null | { email_verified_at: string | null }, isLoading: false } }));
vi.mock('@/models/user', () => ({ useMe: () => invite.me }));
vi.mock('@/models/betaInvitation', () => ({
  usePreviewBetaInvitation: () => ({ mutate: invite.preview, isPending: false, isSuccess: true, data: { valid: true } }),
  useAcceptBetaInvitation: () => ({ mutate: invite.accept, isPending: false, isSuccess: false, isError: false }),
  readPendingInvitation: () => window.sessionStorage.getItem('bscout-pending-invitation'),
  savePendingInvitation: (token: string) => window.sessionStorage.setItem('bscout-pending-invitation', token),
  clearPendingInvitation: () => window.sessionStorage.removeItem('bscout-pending-invitation'),
}));
vi.mock('@/widgets/Header/ui/Header', () => ({ Header: () => null }));
vi.mock('@/shared/ui/PageTransition', () => ({ PageTransition: ({ children }: { children: React.ReactNode }) => children }));

afterEach(() => {
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
  window.localStorage.clear();
  invite.preview.mockReset();
  invite.accept.mockReset();
  invite.me = { data: null, isLoading: false };
});

describe('invite acceptance flow', () => {
  it('reads the secret from the fragment, removes it from the address, and previews without accepting', async () => {
    window.history.replaceState(null, '', '/invite#private-secret');
    render(<InvitePage />);

    await waitFor(() => expect(invite.preview).toHaveBeenCalledWith({ invitation_token: 'private-secret' }));
    expect(window.location.hash).toBe('');
    expect(window.sessionStorage.getItem('bscout-pending-invitation')).toBe('private-secret');
    expect(invite.accept).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Создать аккаунт' })).toHaveAttribute('href', '/register');
  });

  it('accepts only after the verified user explicitly presses the button', async () => {
    window.history.replaceState(null, '', '/invite');
    window.sessionStorage.setItem('bscout-pending-invitation', 'private-secret');
    window.localStorage.setItem('access_token', 'session');
    invite.me = { data: { email_verified_at: '2026-11-28T00:00:00Z' }, isLoading: false };
    render(<InvitePage />);

    const button = await screen.findByRole('button', { name: 'Принять приглашение' });
    expect(invite.accept).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(invite.accept).toHaveBeenCalledWith({ invitation_token: 'private-secret' });
  });
});
