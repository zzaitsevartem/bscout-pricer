import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { SupportInbox } from './SupportInbox';

const state = vi.hoisted(() => ({
  isAdmin: true,
  reply: vi.fn(),
  detail: { data: { user_name: 'Участник', user_email: 'user@example.com', messages: [{ id: 1, sender_id: 8, sender_role: 'user', body: 'Вопрос', created_at: '2026-11-29T12:00:00Z' }] }, isLoading: false, isError: false },
}));

vi.mock('@/models/user', () => ({ useMe: () => ({ data: { id: 9, is_admin: state.isAdmin } }) }));
vi.mock('@/models/support', () => ({
  useAdminSupportConversations: () => ({ data: { items: [{ id: 1, user_id: 8, user_name: 'Участник', user_email: 'user@example.com', created_at: '2026-11-29T12:00:00Z', updated_at: '2026-11-29T12:00:00Z', messages: [] }] }, isLoading: false, isError: false }),
  useAdminSupportConversation: () => state.detail,
  useReplyToSupportConversation: () => ({ mutate: state.reply, isPending: false, isError: false }),
}));

it('lets staff open a private conversation and send a reply', async () => {
  const user = userEvent.setup();
  render(<SupportInbox />);
  await user.click(screen.getByRole('button', { name: /user@example.com/ }));
  expect(screen.getByText('Вопрос')).toBeInTheDocument();
  await user.type(screen.getByLabelText('Ответ участнику'), 'Ответ команды');
  await user.click(screen.getByRole('button', { name: 'Ответить' }));
  expect(state.reply).toHaveBeenCalledWith(
    { id: 1, data: { message: 'Ответ команды' } },
    expect.objectContaining({ onSuccess: expect.any(Function) }),
  );
});

it('hides staff inbox for a regular user', () => {
  state.isAdmin = false;
  render(<SupportInbox />);
  expect(screen.queryByText('Чаты поддержки')).not.toBeInTheDocument();
  state.isAdmin = true;
});
