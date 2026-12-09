import { Service } from '@angular/core';
import { Company } from '../models/company.model';
import { apiFetch } from './api.utils';

/**
 * Service for interacting with the companies table endpoints.
 */
@Service()
export class CompanyService {
  getCompanies(): Promise<Company[]> {
    return apiFetch<Company[]>('/companies');
  }
}
