import { api } from '@/shared/api/axios';
import type {
  InvitationAcceptResponse,
  InvitationPreviewRequest,
  InvitationPreviewResponse,
} from './schema';

export const betaInvitationApi = {
  preview: (data: InvitationPreviewRequest) =>
    api.post<InvitationPreviewResponse>('/beta/invitations/preview', data),
  accept: (data: InvitationPreviewRequest) =>
    api.post<InvitationAcceptResponse>('/beta/invitations/accept', data),
};
