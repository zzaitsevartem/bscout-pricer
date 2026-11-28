import { useMutation, useQueryClient } from '@tanstack/react-query';
import { betaInvitationApi } from './service';
import type { InvitationPreviewRequest } from './schema';

export function usePreviewBetaInvitation() {
  return useMutation({
    mutationFn: (data: InvitationPreviewRequest) =>
      betaInvitationApi.preview(data).then((response) => response.data),
  });
}

export function useAcceptBetaInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: InvitationPreviewRequest) =>
      betaInvitationApi.accept(data).then((response) => response.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user'] });
      queryClient.invalidateQueries({ queryKey: ['user', 'subscription'] });
    },
  });
}
