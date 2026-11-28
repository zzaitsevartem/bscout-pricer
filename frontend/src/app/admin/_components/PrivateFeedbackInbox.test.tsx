import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PrivateFeedbackInbox } from './PrivateFeedbackInbox';

const state = vi.hoisted(() => ({
  list: { data: { items: [{ id: 3, user_id: 5, user_name: 'Участник', user_email: 'participant@example.com', subject: 'Идея', message: 'Сделайте быстрее', created_at: '2026-11-29T12:00:00Z' }] }, isLoading: false, isError: false },
  detail: { data: { id: 3, user_id: 5, user_name: 'Участник', user_email: 'participant@example.com', subject: 'Идея', message: '<script>alert(1)</script>', created_at: '2026-11-29T12:00:00Z' }, isLoading: false, isError: false },
}));

vi.mock('@/models/user', () => ({ useMe: () => ({ data: { id: 9, is_admin: true } }) }));
vi.mock('@/models/support', () => ({
  useAdminPrivateFeedback: () => state.list,
  useAdminPrivateFeedbackItem: () => state.detail,
}));

it('shows private feedback details only after staff selects a list item', async () => {
  const user = userEvent.setup();
  render(<PrivateFeedbackInbox />);
  await user.click(screen.getByRole('button', { name: /Идея/ }));
  expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'История отзывов' })).not.toBeInTheDocument();
});
