import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { email, form, FormField, required, submit } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { UserRole } from '../../models/auth.model';
import { User } from '../../models/user.model';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';

interface CreateUserModel {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

@Component({
  imports: [FormField, RouterLink],
  selector: 'app-users',
  styleUrl: './users.css',
  templateUrl: './users.html',
})
export class Users implements OnInit {
  private readonly userService = inject(UserService);
  private readonly auth = inject(AuthService);

  protected readonly users = signal<User[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly submitting = signal(false);

  protected readonly pageSize = 5;
  protected readonly currentPage = signal(1);

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.users().length / this.pageSize))
  );

  protected readonly pagedUsers = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.users().slice(start, start + this.pageSize);
  });

  private readonly createUserModel = signal<CreateUserModel>({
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
    await this.loadUsers();
  }

  protected async loadUsers(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const list = await this.userService.getUsers();
      this.users.set(list);
      if (this.currentPage() > this.totalPages()) {
        this.currentPage.set(this.totalPages());
      }
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to load users.');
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

    await submit(this.createUserForm, async (fieldTree) => {
      const value = fieldTree().value();
      this.submitting.set(true);
      try {
        const created = await this.userService.createUser({
          name: value.name.trim(),
          email: value.email.trim(),
          password: value.password,
          role: value.role,
          company_id: this.auth.user()?.company_id ?? null,
        });

        this.createUserModel.set({
          name: '',
          email: '',
          password: '',
          role: 'Badgeholders',
        });

        await this.loadUsers();
        this.successMessage.set(`User "${created.name}" has been added.`);
      } catch (err) {
        this.errorMessage.set(err instanceof Error ? err.message : 'Failed to create user.');
      } finally {
        this.submitting.set(false);
      }
    });
  }
}
