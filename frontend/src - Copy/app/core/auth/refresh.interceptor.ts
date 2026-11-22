import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';

interface ApiError {
  error?: { code?: string };
}

export const refreshInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(request).pipe(catchError((error: unknown) => {
    const authError = error instanceof HttpErrorResponse
      && (error.status === 401 || error.status === 403)
      && (error.error as ApiError | null)?.error?.code === 'AUTH_EXPIRED'
      && request.url.startsWith(environment.backendBaseUrl)
      && !request.url.endsWith('/auth/refresh');

    if (!authError) return throwError(() => error);

    return auth.refresh().pipe(
      switchMap(({ token }) => next(request.clone({
        setHeaders: { Authorization: `Bearer ${token}` }
      }))),
      catchError((refreshError: unknown) => {
        auth.clearSession();
        void router.navigate(['/session-expired']);
        return throwError(() => refreshError);
      })
    );
  }));
};
