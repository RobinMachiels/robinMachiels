import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Badge, BadgeStatusFilter, SecurityBadgeItem } from '../../models/badge.model';
import { Company } from '../../models/company.model';
import { Serverroom } from '../../models/serverroom.model';
import { BadgeAccessService } from '../../services/badge-access.service';
import { BadgeService } from '../../services/badge.service';
import { CompanyService } from '../../services/company.service';

@Component({
  imports: [DatePipe],
  selector: 'app-security',
  styleUrl: './security.css',
  templateUrl: './security.html',
})
export class Security implements OnInit {
  private readonly companyService = inject(CompanyService);
  private readonly badgeService = inject(BadgeService);
  private readonly badgeAccessService = inject(BadgeAccessService);

  protected readonly companies = signal<Company[]>([]);
  protected readonly badges = signal<SecurityBadgeItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly selectedCompanyId = signal<string>('all');
  protected readonly statusFilter = signal<BadgeStatusFilter>('all');
  protected readonly searchQuery = signal<string>('');

  protected readonly expandedBadgeId = signal<number | null>(null);
  protected readonly loadingBadgeId = signal<number | null>(null);
  protected readonly accessByBadgeId = signal<Record<number, Serverroom[]>>({});
  protected readonly accessErrorByBadgeId = signal<Record<number, string>>({});

  protected readonly filteredBadges = computed(() => {
    const companyFilter = this.selectedCompanyId();
    const status = this.statusFilter();
    const query = this.searchQuery().trim().toLowerCase();

    return this.badges().filter((badge) => {
      if (companyFilter !== 'all' && String(badge.company_id ?? '') !== companyFilter) {
        return false;
      }

      if (status === 'active' && !badge.isActive) {
        return false;
      }

      if (status === 'revoked' && badge.isActive) {
        return false;
      }

      if (query) {
        const fullName = `${badge.firstName} ${badge.lastname}`.toLowerCase();
        const email = (badge.email ?? '').toLowerCase();
        const companyName = badge.companyName.toLowerCase();
        const idMatch = String(badge.id).includes(query) || `#${badge.id}`.includes(query);
        if (
          !fullName.includes(query) &&
          !email.includes(query) &&
          !companyName.includes(query) &&
          !idMatch
        ) {
          return false;
        }
      }

      return true;
    });
  });

  protected readonly activeCount = computed(
    () => this.filteredBadges().filter((badge) => badge.isActive).length
  );

  protected readonly inactiveCount = computed(
    () => this.filteredBadges().filter((badge) => !badge.isActive).length
  );

  async ngOnInit(): Promise<void> {
    await this.loadOverview();
  }

  protected async loadOverview(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      const companies = await this.companyService.getCompanies();
      this.companies.set(companies);

      const badgeLists = await Promise.all(
        companies.map((company) => this.badgeService.getCompanyBadges(company.id))
      );

      const companyNames = new Map(companies.map((company) => [company.id, company.name]));
      const items: SecurityBadgeItem[] = badgeLists
        .flat()
        .map((badge) => ({
          ...badge,
          companyName: companyNames.get(badge.company_id ?? -1) ?? 'Unknown company',
          isActive: this.isBadgeActive(badge),
        }))
        .sort((a, b) => a.id - b.id);

      this.badges.set(items);
    } catch (err) {
      this.errorMessage.set(
        err instanceof Error ? err.message : 'Failed to load security badge overview.'
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected async toggleBadgeAccess(badgeId: number): Promise<void> {
    if (this.expandedBadgeId() === badgeId) {
      this.expandedBadgeId.set(null);
      return;
    }

    this.expandedBadgeId.set(badgeId);

    if (this.accessByBadgeId()[badgeId] !== undefined) {
      return;
    }

    this.loadingBadgeId.set(badgeId);
    this.accessErrorByBadgeId.update((prev) => {
      const next = { ...prev };
      delete next[badgeId];
      return next;
    });

    try {
      const rooms = await this.badgeAccessService.getBadgeServerrooms(badgeId);
      this.accessByBadgeId.update((prev) => ({ ...prev, [badgeId]: rooms }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load serverroom access for this badge.';
      this.accessErrorByBadgeId.update((prev) => ({ ...prev, [badgeId]: message }));
    } finally {
      this.loadingBadgeId.set(null);
    }
  }

  protected onCompanyChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.selectedCompanyId.set(target.value);
  }

  protected onStatusChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.statusFilter.set(target.value as BadgeStatusFilter);
  }

  protected onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchQuery.set(target.value);
  }

  protected clearFilters(): void {
    this.selectedCompanyId.set('all');
    this.statusFilter.set('all');
    this.searchQuery.set('');
  }

  private isBadgeActive(badge: Badge): boolean {
    if (!badge.validUntil) {
      return true;
    }
    return Date.parse(badge.validUntil) > Date.now();
  }
}
