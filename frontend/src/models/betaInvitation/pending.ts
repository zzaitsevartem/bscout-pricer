export const PENDING_INVITATION_KEY = 'bscout-pending-invitation';

export function readPendingInvitation(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(PENDING_INVITATION_KEY);
}

export function savePendingInvitation(token: string): void {
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(PENDING_INVITATION_KEY, token);
  }
}

export function clearPendingInvitation(): void {
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(PENDING_INVITATION_KEY);
  }
}
