import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvitationsSection } from './InvitationsSection';

const state = vi.hoisted(() => ({ revokeAccess: vi.fn(), revoke: vi.fn(), create: vi.fn(), reissue: vi.fn(), update: vi.fn() }));
vi.mock('@/models/admin', () => ({
  useBetaInvitations: () => ({ isLoading: false, isFetching: false, isError: false, refetch: vi.fn(), data: {
    capacity: 400, accepted_count: 1, remaining_count: 399, beta_ends_at: '2026-12-31T20:00:00Z',
    invitations: [{ id: 7, email: 'member@example.test', status: 'accepted', link_expires_at: '2026-12-01T20:00:00Z', accepted_at: '2026-11-28T12:00:00Z', access_revoked_at: null, created_at: '2026-11-25T12:00:00Z' }],
  } }),
  useCreateBetaInvitation: () => ({ mutate: state.create, isPending: false }),
  useUpdateBetaCampaign: () => ({ mutate: state.update, isPending: false }),
  useRevokeBetaInvitation: () => ({ mutate: state.revoke, isPending: false }),
  useReissueBetaInvitation: () => ({ mutate: state.reissue, isPending: false }),
  useRevokeBetaAccess: () => ({ mutate: state.revokeAccess, isPending: false }),
}));

afterEach(() => {
  state.revokeAccess.mockReset(); state.revoke.mockReset(); state.create.mockReset(); state.reissue.mockReset(); state.update.mockReset();
});

describe('admin invitation seats', () => {
  it('shows the seat summary and uses a separate access revocation action for accepted invitations', () => {
    render(<InvitationsSection />);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('399')).toBeInTheDocument();
    expect(screen.getByText('member@example.test')).toBeInTheDocument();
    expect(screen.getByText('Принята')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отозвать доступ' }));
    expect(state.revokeAccess).toHaveBeenCalledWith(7);
    expect(state.revoke).not.toHaveBeenCalled();
  });
});
