import { api } from '@/shared/api/axios';
import type {
  RegisterRequest,
  LoginRequest,
  RefreshRequest,
  TokenResponse,
  PasswordResetRequest,
  PasswordResetConfirm,
  MessageResponse,
  VkAuthorizeResponse,
  VkCallbackRequest,
  VkAuthResponse,
} from './schema';

export const VK_LINK_STATE_KEY = 'bscout-vk-link-state';

export const authApi = {
  register: (data: RegisterRequest) => api.post<TokenResponse>('/auth/register', data),

  login: (data: LoginRequest) => api.post<TokenResponse>('/auth/login', data),

  refresh: (data: RefreshRequest) => api.post<TokenResponse>('/auth/refresh', data),

  logout: () => api.post('/auth/logout'),

  confirmEmail: (token: string) =>
    api.post<{ email_verified: boolean; email_verified_at: string }>('/auth/email/confirm', {
      token,
    }),

  usernameAvailable: (username: string) =>
    api.get<{ available: boolean }>('/auth/username-available', { params: { username } }),

  requestPasswordReset: (data: PasswordResetRequest) =>
    api.post<MessageResponse>('/auth/password-reset/request', data),

  confirmPasswordReset: (data: Omit<PasswordResetConfirm, 'confirm_password'>) =>
    api.post<MessageResponse>('/auth/password-reset/confirm', data),

  vkAuthorize: () => api.get<VkAuthorizeResponse>('/auth/vk/authorize'),

  vkCallback: (data: VkCallbackRequest) => api.post<VkAuthResponse>('/auth/vk/callback', data),

  vkLinkStatus: () => api.get<{ linked: boolean }>('/auth/vk/link'),

  vkLinkAuthorize: (currentPassword: string) =>
    api.post<VkAuthorizeResponse>('/auth/vk/link/authorize', { current_password: currentPassword }),

  vkLink: (data: VkCallbackRequest) => api.post('/auth/vk/link', data),

  vkUnlink: () => api.delete('/auth/vk/link'),
};
