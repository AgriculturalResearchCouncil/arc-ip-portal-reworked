import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { AppRole } from './auth.models';

export const roleGuard: CanActivateFn = (route) => {
  const allowed = route.data['roles'] as AppRole[] | undefined;
  if (!allowed?.length) return true;

  const roles = inject(AuthService).user?.roles ?? [];
  return allowed.some((role) => roles.includes(role))
    ? true
    : inject(Router).createUrlTree(['/forbidden']);
};
