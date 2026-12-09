export interface Badge {
  id: number;
  firstName: string;
  lastname: string;
  validUntil: string | null;
  user_id: number;
  created_at?: string;
  updated_at?: string;
  email?: string;
  company_id?: number | null;
}

export interface CreateBadgeRequest {
  firstName: string;
  lastname: string;
  validUntil?: string | null;
  company_id?: number | null;
  user_id?: number;
  email?: string;
  password?: string;
}

export interface UpdateBadgeStatusRequest {
  active: boolean;
  validUntil?: string | null;
}

export type BadgeStatusFilter = 'all' | 'active' | 'revoked';

export interface SecurityBadgeItem extends Badge {
  companyName: string;
  isActive: boolean;
}
