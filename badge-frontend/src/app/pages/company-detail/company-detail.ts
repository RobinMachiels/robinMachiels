import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { email, form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { UserRole } from '../../models/auth.model';
import { Company } from '../../models/company.model';
import { User } from '../../models/user.model';
import { AuthService } from '../../services/auth.service';
import { CompanyService } from '../../services/company.service';
import { UserService } from '../../services/user.service';

interface CreateCompanyUserModel {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

@Component({
  imports: [FormField, RouterLink],
  selector: 'app-company-detail',
  styleUrl: './company-detail.css',
  templateUrl: './company-detail.html',
})
export class CompanyDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly companyService = inject(CompanyService);
  private readonly userService = inject(UserService);
  protected readonly auth = inject(AuthService);

  protected readonly companyId = signal<number>(0);
  protected readonly company = signal<Company | null>(null);
  protected readonly users = signal<User[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly submitting = signal(false);
  protected readonly deletingUserId = signal<number | null>(null);

  protected readonly pageSize = 5;
  protected readonly currentPage = signal(1);

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.users().length / this.pageSize))
  );

  protected readonly pagedUsers = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.users().slice(start, start + this.pageSize);
  });

  protected readonly availableRoles = computed<UserRole[]>(() => {
    const baseRoles: UserRole[] = ['Badgeholders', 'Clients', 'Security', 'NOC admins'];
    if (this.auth.user()?.role === 'Superadmin') {
      return [...baseRoles, 'Superadmin'];
    }
    return baseRoles;
  });

  private readonly createUserModel = signal<CreateCompanyUserModel>({
    name: '',
    email: '',
    password: '',
    role: 'Badgeholders',
  });

  protected readonly createUserForm = form(this.createUserModel, (schemaPath) => {
    required(schemaPath.name, { message: 'Name is required.' });
    required(schemaPath.email, { message: 'Email is required.' });
    email(schemaPath.email, { message: 'Enter a valid email address.' });
    required(schemaPath.password, { message: 'Password is required.' });
    required(schemaPath.role, { message: 'Role is required.' });
  });

  async ngOnInit(): Promise<void> {
    const idParam = Number(this.route.snapshot.paramMap.get('id'));
    if (!Number.isFinite(idParam) || idParam <= 0) {
      this.errorMessage.set('Invalid company ID.');
      this.loading.set(false);
      return;
    }

    this.companyId.set(idParam);
    await this.loadData();
  }

  protected async loadData(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const [companies, allUsers] = await Promise.all([
        this.companyService.getCompanies(),
        this.userService.getUsers(),
      ]);

      const foundCompany = companies.find((c) => c.id === this.companyId()) ?? null;
      this.company.set(foundCompany);

      if (!foundCompany) {
        this.errorMessage.set('Company not found.');
        this.users.set([]);
        return;
      }

      const companyUsers = allUsers.filter((u) => u.company_id === foundCompany.id);
      this.users.set(companyUsers);

      if (this.currentPage() > this.totalPages()) {
        this.currentPage.set(this.totalPages());
      }
    } catch (err) {
      this.errorMessage.set(
        err instanceof Error ? err.message : 'Failed to load company details.'
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  protected async onCreateUser(event: Event): Promise<void> {
    event.preventDefault();
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const targetCompany = this.company();
    if (!targetCompany) {
      return;
    }

    await submit(this.createUserForm, async (fieldTree) => {
      const value = fieldTree().value();
      this.submitting.set(true);
      try {
        const created = await this.userService.createUser({
          name: value.name.trim(),
          email: value.email.trim(),
          password: value.password,
          role: value.role,
          company_id: targetCompany.id,
        });

        this.createUserModel.set({
          name: '',
          email: '',
          password: '',
          role: 'Badgeholders',
        });

        await this.loadData();
        this.successMessage.set(`User "${created.name}" has been added to ${targetCompany.name}.`);
      } catch (err) {
        this.errorMessage.set(err instanceof Error ? err.message : 'Failed to create user.');
      } finally {
        this.submitting.set(false);
      }
    });
  }

  protected async onDeleteUser(user: User): Promise<void> {
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.deletingUserId.set(user.id);

    try {
      await this.userService.deleteUser(user.id);
      await this.loadData();
      this.successMessage.set(`User "${user.name}" has been deleted.`);
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      this.deletingUserId.set(null);
    }
  }
}
