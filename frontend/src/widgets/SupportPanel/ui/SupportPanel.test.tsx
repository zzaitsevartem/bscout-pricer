import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { SupportPanel } from './SupportPanel';

const state = vi.hoisted(() => ({
  isAuth: true,
  conversation: { data: { id: 1, messages: [{ id: 2, sender_id: 8, sender_role: 'staff', body: '<img src=x onerror=alert(1)>', created_at: '2026-11-29T12:00:00Z' }] }, isLoading: false, isError: false },
  conversationQuery: vi.fn(),
  sendFeedback: vi.fn(), sendMessage: vi.fn(),
}));

vi.mock('effector-react', () => ({ useUnit: () => state.isAuth }));
vi.mock('@/models/user', () => ({ useMe: () => ({ data: state.isAuth ? { id: 8 } : undefined }) }));
vi.mock('@/models/support', () => ({
  useMySupportConversation: (...args: unknown[]) => { state.conversationQuery(...args); return state.conversation; },
  useSendPrivateFeedback: () => ({ mutate: state.sendFeedback, isPending: false, isSuccess: false, isError: false }),
  useSendSupportMessage: () => ({ mutate: state.sendMessage, isPending: false, isError: false }),
}));

afterEach(() => {
  state.isAuth = true;
  state.conversationQuery.mockReset();
  state.sendFeedback.mockReset();
  state.sendMessage.mockReset();
});

it('shows the staff reply as text and sends only the owner message', async () => {
  const user = userEvent.setup();
  render(<SupportPanel betaActive />);
  await user.click(screen.getByRole('button', { name: 'Поддержка' }));
  expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  await user.type(screen.getByLabelText('Сообщение команде поддержки'), 'Нужна помощь');
  expect(screen.getByRole('button', { name: 'Скрыть поддержку' })).toHaveAttribute('aria-expanded', 'true');
  await user.click(screen.getByRole('button', { name: 'Отправить' }));
  await waitFor(() => expect(state.sendMessage).toHaveBeenCalledWith(
    { message: 'Нужна помощь' },
    expect.objectContaining({ onSuccess: expect.any(Function) }),
  ));
});

it('submits a private feedback form without exposing a feedback history', async () => {
  const user = userEvent.setup();
  render(<SupportPanel betaActive />);
  await user.click(screen.getByRole('button', { name: 'Поддержка' }));
  await user.click(screen.getByRole('button', { name: 'Закрытый отзыв' }));
  await user.type(screen.getByLabelText('Тема'), 'Предложение');
  await user.type(screen.getByLabelText('Отзыв'), 'Добавьте фильтр');
  await user.click(screen.getByRole('button', { name: 'Отправить отзыв' }));
  expect(state.sendFeedback).toHaveBeenCalledWith(
    { subject: 'Предложение', message: 'Добавьте фильтр' },
    expect.objectContaining({ onSuccess: expect.any(Function) }),
  );
  expect(screen.queryByText('История отзывов')).not.toBeInTheDocument();
});

it('returns focus to the launcher when Escape closes the chat', async () => {
  const user = userEvent.setup();
  render(<SupportPanel betaActive />);
  const launcher = screen.getByRole('button', { name: 'Поддержка' });

  await user.click(launcher);
  const closeButton = screen.getByRole('button', { name: 'Закрыть поддержку' });
  const panel = screen.getByRole('region', { name: 'Поддержка BScout' });
  await waitFor(() => expect(closeButton).toHaveFocus());
  await user.keyboard('{Escape}');

  expect(launcher).toHaveFocus();
  expect(launcher).toHaveAttribute('aria-expanded', 'false');
  expect(panel).toHaveAttribute('aria-hidden', 'true');
  expect(panel).toHaveAttribute('inert');
});

it('keeps support chat available when closed beta feedback is disabled', async () => {
  const user = userEvent.setup();
  render(<SupportPanel betaActive={false} />);

  expect(screen.getByRole('button', { name: 'Поддержка' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Закрытый отзыв' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Поддержка' }));
  expect(screen.getByLabelText('Сообщение команде поддержки')).toBeInTheDocument();
});

it('offers guests a login route without exposing the private conversation or composer', async () => {
  const user = userEvent.setup();
  state.isAuth = false;
  render(<SupportPanel betaActive={false} />);

  await user.click(screen.getByRole('button', { name: 'Поддержка' }));

  expect(screen.getByRole('link', { name: 'Войти для поддержки' })).toHaveAttribute('href', '/login?from=support');
  expect(screen.queryByLabelText('Сообщения поддержки')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Сообщение команде поддержки')).not.toBeInTheDocument();
  expect(state.conversationQuery).toHaveBeenLastCalledWith(undefined, false);
  expect(state.sendMessage).not.toHaveBeenCalled();
});
