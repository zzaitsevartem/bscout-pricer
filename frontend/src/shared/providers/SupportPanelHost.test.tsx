import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SupportPanelHost } from './SupportPanelHost';

const state = vi.hoisted(() => ({ pathname: '/', isAuth: true }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('effector-react', () => ({ useUnit: () => state.isAuth }));
vi.mock('@/models/user', () => ({ useUserAccess: () => ({ data: { beta: { active: false } } }) }));
vi.mock('@/widgets/SupportPanel/ui/SupportPanel', () => ({
  SupportPanel: ({ betaActive }: { betaActive: boolean }) => (
    <button data-testid="support-panel" data-beta-active={betaActive}>Поддержка</button>
  ),
}));

afterEach(() => {
  state.pathname = '/';
  state.isAuth = true;
  vi.clearAllMocks();
});

it.each(['/', '/contacts', '/search', '/product/1', '/account'])('mounts one support panel on %s for signed-in users', (pathname) => {
  state.pathname = pathname;
  render(<SupportPanelHost />);

  expect(screen.getAllByTestId('support-panel')).toHaveLength(1);
  expect(screen.getByTestId('support-panel')).toHaveAttribute('data-beta-active', 'false');
});

it.each(['/admin', '/admin/support', '/login', '/register', '/reset-password', '/invite', '/auth/vk/callback'])('hides support on %s', (pathname) => {
  state.pathname = pathname;
  render(<SupportPanelHost />);

  expect(screen.queryByTestId('support-panel')).not.toBeInTheDocument();
});

it('shows the support launcher to guests on normal pages', () => {
  state.isAuth = false;
  render(<SupportPanelHost />);

  expect(screen.getAllByTestId('support-panel')).toHaveLength(1);
});
