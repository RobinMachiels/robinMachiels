import { Service } from '@angular/core';
import { Badge, CreateBadgeRequest, UpdateBadgeStatusRequest } from '../models/badge.model';
import { apiFetch } from './api.utils';

/**
 * Service for interacting with the badges table endpoints.
 */
@Service()
export class BadgeService {
  getMyBadges(): Promise<Badge[]> {
    return apiFetch<Badge[]>('/my-badges');
  }

  getCompanyBadges(companyId: number): Promise<Badge[]> {
    return apiFetch<Badge[]>(`/badges/${companyId}`);
  }

  getBadge(badgeId: number): Promise<Badge> {
    return apiFetch<Badge>(`/badge/${badgeId}`);
  }

  createBadge(payload: CreateBadgeRequest): Promise<Badge> {
    return apiFetch<Badge>('/badges', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateBadgeStatus(
    badgeId: number,
    payload: UpdateBadgeStatusRequest
  ): Promise<{ message: string; validUntil?: string | null }> {
    return apiFetch<{ message: string; validUntil?: string | null }>(`/badges/${badgeId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  deleteBadge(badgeId: number): Promise<void> {
    return apiFetch<void>(`/badges/${badgeId}`, {
      method: 'DELETE',
    });
  }
}
