import { api } from '@/shared/api/axios';
import type {
  PrivateFeedbackList,
  PrivateFeedback,
  PrivateFeedbackRequest,
  SupportConversation,
  SupportConversationList,
  SupportMessageList,
  SupportMessageRequest,
} from './schema';

export const supportApi = {
  getMyConversation: () => api.get<SupportConversation>('/support/conversations/me'),
  getMyMessages: () => api.get<SupportMessageList>('/support/conversations/me/messages'),
  sendMyMessage: (data: SupportMessageRequest) =>
    api.post<SupportMessageList>('/support/conversations/me/messages', data),
  sendPrivateFeedback: (data: PrivateFeedbackRequest) => api.post('/feedback/private', data),
  getAdminConversations: () => api.get<SupportConversationList>('/admin/support/conversations'),
  getAdminConversation: (id: number) =>
    api.get<SupportConversation>(`/admin/support/conversations/${id}`),
  replyToConversation: (id: number, data: SupportMessageRequest) =>
    api.post<SupportMessageList>(`/admin/support/conversations/${id}/messages`, data),
  getPrivateFeedback: () => api.get<PrivateFeedbackList>('/admin/feedback'),
  getPrivateFeedbackItem: (id: number) => api.get<PrivateFeedback>(`/admin/feedback/${id}`),
};
