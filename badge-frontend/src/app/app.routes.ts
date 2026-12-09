import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { clientManagerGuard } from './guards/role.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: '',
    pathMatch: 'full',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/profile/profile').then((m) => m.Profile),
  },
  {
    path: 'my-badges',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/my-badges/my-badges').then((m) => m.MyBadges),
  },
  {
    path: 'users',
    canActivate: [clientManagerGuard],
    loadComponent: () => import('./pages/users/users').then((m) => m.Users),
  },
  {
    path: 'users/:id',
    canActivate: [clientManagerGuard],
    loadComponent: () => import('./pages/user-detail/user-detail').then((m) => m.UserDetail),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
