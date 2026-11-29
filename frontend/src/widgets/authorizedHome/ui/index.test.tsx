import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthorizedHome } from './index';

const state = vi.hoisted(() => ({ access: { effective_plan: 'basic', beta: { active: false } } }));

vi.mock('effector-react', () => ({ useUnit: () => true }));
vi.mock('@/models/user', () => ({
  useMe: () => ({ data: { id: 8 } }),
  useUserAccess: () => ({ data: state.access }),
}));
vi.mock('@/models/tracking', () => ({ useTrackingUsage: () => ({ data: { used: 0 } }) }));
vi.mock('@/models/notification', () => ({ useUnreadNotificationCount: () => ({ data: { unread_count: 0 } }) }));
vi.mock('@/shared/config/beta', () => ({ BETA_MODE: false }));
vi.mock('./AuthorizedHero', () => ({ AuthorizedHero: () => null }));
vi.mock('./TariffStrip', () => ({ TariffStrip: () => null }));
vi.mock('./DeviceTracking', () => ({ DeviceTracking: () => null }));
vi.mock('./TrackingOverview', () => ({ TrackingOverview: () => null }));
vi.mock('./QuickAccess', () => ({ QuickAccess: () => null }));
vi.mock('./NotificationsFeed', () => ({ NotificationsFeed: () => null }));

afterEach(() => vi.clearAllMocks());

it('does not mount a second support panel inside the home content', () => {
  render(<AuthorizedHome />);

  expect(screen.queryByTestId('support-panel')).not.toBeInTheDocument();
});
