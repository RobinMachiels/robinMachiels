import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const clientManagerGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const authenticated = await auth.ensureSessionLoaded();
  if (!authenticated) {
    return router.createUrlTree(['/login']);
  }

  if (auth.canManageUsers()) {
    return true;
  }

  return router.createUrlTree(['/']);
};
