import { Service } from '@angular/core';
import { Company, CreateCompanyRequest } from '../models/company.model';
import { apiFetch } from './api.utils';

/**
 * Service for interacting with the companies table endpoints.
 */
@Service()
export class CompanyService {
  getCompanies(): Promise<Company[]> {
    return apiFetch<Company[]>('/companies');
  }

  createCompany(payload: CreateCompanyRequest): Promise<Company> {
    return apiFetch<Company>('/companies', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}
