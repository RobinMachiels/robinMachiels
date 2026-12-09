import { Service } from '@angular/core';
import { Serverroom } from '../models/serverroom.model';
import { apiFetch } from './api.utils';

/**
 * Service for interacting with the serverrooms table endpoints.
 */
@Service()
export class ServerroomService {
  getCompanyServerrooms(companyId: number): Promise<Serverroom[]> {
    return apiFetch<Serverroom[]>(`/serverrooms/${companyId}`);
  }

  getAllServerrooms(): Promise<Serverroom[]> {
    return apiFetch<Serverroom[]>('/serverrooms');
  }
}
