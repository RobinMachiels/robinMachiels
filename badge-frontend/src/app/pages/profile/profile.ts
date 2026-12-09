import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Company } from '../../models/company.model';
import { AuthService } from '../../services/auth.service';
import { CompanyService } from '../../services/company.service';

@Component({
  imports: [RouterLink],
  selector: 'app-profile',
  styleUrl: './profile.css',
  templateUrl: './profile.html',
})
export class Profile implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly companyService = inject(CompanyService);

  private readonly companies = signal<Company[]>([]);
  protected readonly loadingCompany = signal(false);
  protected readonly companyError = signal<string | null>(null);

  protected readonly userCompany = computed(() => {
    const companyId = this.auth.user()?.company_id;
    if (!companyId) {
      return null;
    }
    return this.companies().find((c) => c.id === companyId) ?? null;
  });

  async ngOnInit(): Promise<void> {
    if (!this.auth.user()?.company_id) {
      return;
    }

    this.loadingCompany.set(true);
    try {
      const list = await this.companyService.getCompanies();
      this.companies.set(list);
    } catch (err) {
      this.companyError.set(
        err instanceof Error ? err.message : 'Could not load company information.'
      );
    } finally {
      this.loadingCompany.set(false);
    }
  }
}
