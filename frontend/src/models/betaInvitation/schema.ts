import { z } from 'zod';

export const invitationPreviewRequestSchema = z.object({
  invitation_token: z.string().min(1),
});

export const invitationPreviewResponseSchema = z.object({ valid: z.boolean() });

export const invitationAcceptResponseSchema = z.object({
  accepted: z.boolean(),
  beta_ends_at: z.string(),
});

export type InvitationPreviewRequest = z.infer<typeof invitationPreviewRequestSchema>;
export type InvitationPreviewResponse = z.infer<typeof invitationPreviewResponseSchema>;
export type InvitationAcceptResponse = z.infer<typeof invitationAcceptResponseSchema>;
