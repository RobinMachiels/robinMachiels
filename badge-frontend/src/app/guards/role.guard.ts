import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

function requireRole(predicate: (auth: AuthService) => boolean): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
    const router = inject(Router);

    const authenticated = await auth.ensureSessionLoaded();
    if (!authenticated) {
      return router.createUrlTree(['/login']);
    }

    if (predicate(auth)) {
      return true;
    }

    return router.createUrlTree(['/']);
  };
}

export const clientManagerGuard: CanActivateFn = requireRole((auth) => auth.canManageUsers());

export const companyManagerGuard: CanActivateFn = requireRole((auth) => auth.canManageCompanies());

export const securityGuard: CanActivateFn = requireRole((auth) => auth.canViewSecurity());
