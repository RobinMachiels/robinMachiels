export type UserRole = 'Superadmin' | 'NOC admins' | 'Security' | 'Clients' | 'Badgeholders';

export interface ApiErrorResponse {
  error?: string;
  message?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  message: string;
  token: string;
}
