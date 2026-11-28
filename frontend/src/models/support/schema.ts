import { z } from 'zod';

export const supportMessageSchema = z.object({
  id: z.number(),
  sender_id: z.number(),
  sender_role: z.string(),
  body: z.string(),
  created_at: z.string(),
});

export const supportMessageListSchema = z.object({ items: z.array(supportMessageSchema) });
export type SupportMessageList = z.infer<typeof supportMessageListSchema>;

export const supportConversationSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  user_name: z.string(),
  user_email: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  messages: z.array(supportMessageSchema).default([]),
});

export const supportConversationListSchema = z.object({ items: z.array(supportConversationSchema) });

export const supportMessageRequestSchema = z.object({
  message: z.string().trim().min(1, 'Напишите сообщение').max(5000),
});

export const privateFeedbackRequestSchema = z.object({
  subject: z.string().trim().min(1, 'Укажите тему').max(200),
  message: z.string().trim().min(1, 'Напишите сообщение').max(5000),
});

export const privateFeedbackSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  user_name: z.string(),
  user_email: z.string(),
  subject: z.string(),
  message: z.string(),
  created_at: z.string(),
});

export const privateFeedbackListSchema = z.object({ items: z.array(privateFeedbackSchema) });

export type SupportMessage = z.infer<typeof supportMessageSchema>;
export type SupportConversation = z.infer<typeof supportConversationSchema>;
export type SupportConversationList = z.infer<typeof supportConversationListSchema>;
export type SupportMessageRequest = z.infer<typeof supportMessageRequestSchema>;
export type PrivateFeedbackRequest = z.infer<typeof privateFeedbackRequestSchema>;
export type PrivateFeedback = z.infer<typeof privateFeedbackSchema>;
export type PrivateFeedbackList = z.infer<typeof privateFeedbackListSchema>;
