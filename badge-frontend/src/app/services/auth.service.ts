import { computed, inject, Service, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LoginRequest, LoginResponse } from '../models/auth.model';
import { User } from '../models/user.model';
import { apiFetch } from './api.utils';

/**
 * Manages httpOnly cookie authentication and the current user session using fetch().
 */
@Service()
export class AuthService {
  private readonly router = inject(Router);

  private readonly _user = signal<User | null>(null);
  private readonly _initialized = signal(false);

  readonly user = this._user.asReadonly();
  readonly initialized = this._initialized.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly isBadgeholder = computed(() => this._user()?.role === 'Badgeholders');
  readonly canManageUsers = computed(() => {
    const role = this._user()?.role;
    return role === 'Clients' || role === 'Superadmin' || role === 'NOC admins';
  });
  readonly canManageCompanies = computed(() => {
    const role = this._user()?.role;
    return role === 'Superadmin' || role === 'NOC admins';
  });
  readonly canViewSecurity = computed(() => {
    const role = this._user()?.role;
    return role === 'Security' || role === 'Superadmin';
  });

  async ensureSessionLoaded(): Promise<boolean> {
    if (this._initialized() && this._user()) {
      return true;
    }

    try {
      const profile = await apiFetch<User>('/me');
      this._user.set(profile);
      this._initialized.set(true);
      return true;
    } catch {
      this._user.set(null);
      this._initialized.set(true);
      return false;
    }
  }

  async login(email: string, password: string): Promise<void> {
    const payload: LoginRequest = { email, password };
    await apiFetch<LoginResponse>('/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const profile = await apiFetch<User>('/me');
    this._user.set(profile);
    this._initialized.set(true);
  }

  async logout(): Promise<void> {
    try {
      await apiFetch<void>('/logout', { method: 'POST' });
    } catch {
      // Clear local session state even if the logout request fails.
    }

    this._user.set(null);
    this._initialized.set(true);
    await this.router.navigateByUrl('/login');
  }
}
