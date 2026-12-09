import { Service } from '@angular/core';
import { BadgeAccessRequest, BadgeAccessResponse } from '../models/badge-access.model';
import { Serverroom } from '../models/serverroom.model';
import { apiFetch } from './api.utils';

/**
 * Service for interacting with the badge_serverroom_access table endpoints.
 */
@Service()
export class BadgeAccessService {
  getBadgeServerrooms(badgeId: number): Promise<Serverroom[]> {
    return apiFetch<Serverroom[]>(`/badge_access/${badgeId}`);
  }

  grantAccess(payload: BadgeAccessRequest): Promise<BadgeAccessResponse> {
    return apiFetch<BadgeAccessResponse>('/badge-access', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  revokeAccess(payload: BadgeAccessRequest): Promise<void> {
    return apiFetch<void>('/badge-access', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
  }
}
