import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { Company, CreateCompanyRequest } from '../../models/company.model';
import { CompanyService } from '../../services/company.service';

@Component({
  imports: [FormField, RouterLink],
  selector: 'app-companies',
  styleUrl: './companies.css',
  templateUrl: './companies.html',
})
export class Companies implements OnInit {
  private readonly companyService = inject(CompanyService);

  protected readonly companies = signal<Company[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly submitting = signal(false);

  protected readonly pageSize = 5;
  protected readonly currentPage = signal(1);

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.companies().length / this.pageSize))
  );

  protected readonly pagedCompanies = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.companies().slice(start, start + this.pageSize);
  });

  private readonly createCompanyModel = signal<CreateCompanyRequest>({
    name: '',
    address: '',
    city: '',
    zip: '',
  });

  protected readonly createCompanyForm = form(this.createCompanyModel, (schemaPath) => {
    required(schemaPath.name, { message: 'Name is required.' });
    required(schemaPath.address, { message: 'Address is required.' });
    required(schemaPath.city, { message: 'City is required.' });
    required(schemaPath.zip, { message: 'ZIP code is required.' });
  });

  async ngOnInit(): Promise<void> {
    await this.loadCompanies();
  }

  protected async loadCompanies(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const list = await this.companyService.getCompanies();
      this.companies.set(list);
      if (this.currentPage() > this.totalPages()) {
        this.currentPage.set(this.totalPages());
      }
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to load companies.');
    } finally {
      this.loading.set(false);
    }
  }

  protected goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  protected async onCreateCompany(event: Event): Promise<void> {
    event.preventDefault();
    this.errorMessage.set(null);
    this.successMessage.set(null);

    await submit(this.createCompanyForm, async (fieldTree) => {
      const value = fieldTree().value();
      this.submitting.set(true);
      try {
        const created = await this.companyService.createCompany({
          name: value.name.trim(),
          address: value.address.trim(),
          city: value.city.trim(),
          zip: value.zip.trim(),
        });

        this.createCompanyModel.set({
          name: '',
          address: '',
          city: '',
          zip: '',
        });

        await this.loadCompanies();
        this.successMessage.set(`Company "${created.name}" has been added.`);
      } catch (err) {
        this.errorMessage.set(err instanceof Error ? err.message : 'Failed to create company.');
      } finally {
        this.submitting.set(false);
      }
    });
  }
}
