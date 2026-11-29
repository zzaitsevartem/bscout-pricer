import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvitationsSection } from './InvitationsSection';

const state = vi.hoisted(() => ({ revokeAccess: vi.fn(), revoke: vi.fn(), create: vi.fn(), reissue: vi.fn(), update: vi.fn(), pause: vi.fn(), issuancePaused: false }));
vi.mock('@/models/admin', () => ({
  useBetaInvitations: () => ({ isLoading: false, isFetching: false, isError: false, refetch: vi.fn(), data: {
    capacity: 400, accepted_count: 1, remaining_count: 399, beta_ends_at: '2026-12-31T20:00:00Z',
    issuance_paused: state.issuancePaused,
    invitations: [
      { id: 7, email: 'member@example.test', status: 'accepted', link_expires_at: '2026-12-01T20:00:00Z', accepted_at: '2026-11-28T12:00:00Z', access_revoked_at: null, created_at: '2026-11-25T12:00:00Z' },
      { id: 8, email: 'pending@example.test', status: 'pending', link_expires_at: '2026-12-02T20:00:00Z', accepted_at: null, access_revoked_at: null, created_at: '2026-11-26T12:00:00Z' },
    ],
  } }),
  useCreateBetaInvitation: () => ({ mutate: state.create, isPending: false }),
  useUpdateBetaCampaign: () => ({ mutate: state.update, isPending: false }),
  useUpdateBetaIssuancePaused: () => ({ mutate: state.pause, isPending: false }),
  useRevokeBetaInvitation: () => ({ mutate: state.revoke, isPending: false }),
  useReissueBetaInvitation: () => ({ mutate: state.reissue, isPending: false }),
  useRevokeBetaAccess: () => ({ mutate: state.revokeAccess, isPending: false }),
}));

afterEach(() => {
  state.revokeAccess.mockReset(); state.revoke.mockReset(); state.create.mockReset(); state.reissue.mockReset(); state.update.mockReset(); state.pause.mockReset();
  state.issuancePaused = false;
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

  it('pauses issuance with a partial campaign update that cannot overwrite the deadline', () => {
    render(<InvitationsSection />);

    fireEvent.click(screen.getByRole('button', { name: 'Приостановить выдачу' }));

    expect(state.pause).toHaveBeenCalledWith({ issuance_paused: true });
    expect(state.pause.mock.calls[0][0]).not.toHaveProperty('beta_ends_at');
    expect(state.update).not.toHaveBeenCalled();
  });

  it('disables new and reissued links while paused while keeping issued access controls visible', () => {
    state.issuancePaused = true;
    render(<InvitationsSection />);

    expect(screen.getByText(/уже отправленные ссылки и выданный доступ продолжают работать/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Возобновить выдачу' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выпустить' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Перевыпустить' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отозвать доступ' })).toBeEnabled();
  });
});
