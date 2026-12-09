import { UserRole } from './auth.model';
import { Badge } from './badge.model';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  company_id: number | null;
  badge?: Badge | null;
}

export interface CreateUserRequest {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  company_id?: number | null;
}
