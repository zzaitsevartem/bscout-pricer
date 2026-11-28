import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supportApi } from './service';
import type { PrivateFeedbackRequest, SupportMessageRequest } from './schema';

const mineKey = (userId: number) => ['support', 'mine', userId] as const;
const adminKey = (adminId: number) => ['admin', 'support', adminId] as const;
const feedbackKey = (adminId: number) => ['admin', 'private-feedback', adminId] as const;

export function useMySupportConversation(userId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: mineKey(userId ?? 0),
    queryFn: () => supportApi.getMyConversation().then((response) => response.data),
    enabled,
    retry: false,
    refetchInterval: enabled ? 5000 : false,
  });
}

export function useSendSupportMessage(userId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: SupportMessageRequest) => supportApi.sendMyMessage(data),
    onSuccess: () => {
      if (userId) void queryClient.invalidateQueries({ queryKey: mineKey(userId) });
    },
  });
}

export function useSendPrivateFeedback() {
  return useMutation({
    mutationFn: (data: PrivateFeedbackRequest) => supportApi.sendPrivateFeedback(data),
  });
}

export function useAdminSupportConversations(adminId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: adminKey(adminId ?? 0),
    queryFn: () => supportApi.getAdminConversations().then((response) => response.data),
    enabled,
    retry: false,
  });
}

export function useAdminSupportConversation(adminId: number | undefined, id: number | null, enabled: boolean) {
  return useQuery({
    queryKey: [...adminKey(adminId ?? 0), id],
    queryFn: () => supportApi.getAdminConversation(id!).then((response) => response.data),
    enabled: enabled && id !== null,
    retry: false,
    refetchInterval: enabled && id !== null ? 5000 : false,
  });
}

export function useReplyToSupportConversation(adminId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: SupportMessageRequest }) =>
      supportApi.replyToConversation(id, data),
    onSuccess: (_response, { id }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: [...adminKey(adminId ?? 0), id] }),
        queryClient.invalidateQueries({ queryKey: adminKey(adminId ?? 0) }),
        queryClient.invalidateQueries({ queryKey: ['support', 'mine'] }),
      ]),
  });
}

export function useAdminPrivateFeedback(adminId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: feedbackKey(adminId ?? 0),
    queryFn: () => supportApi.getPrivateFeedback().then((response) => response.data),
    enabled,
    retry: false,
  });
}

export function useAdminPrivateFeedbackItem(adminId: number | undefined, id: number | null, enabled: boolean) {
  return useQuery({
    queryKey: [...feedbackKey(adminId ?? 0), id],
    queryFn: () => supportApi.getPrivateFeedbackItem(id!).then((response) => response.data),
    enabled: enabled && id !== null,
    retry: false,
  });
}
