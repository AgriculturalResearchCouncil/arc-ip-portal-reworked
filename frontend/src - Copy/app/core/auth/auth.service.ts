import { Injectable, inject } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AppRole, AuthUser, LoginResponse } from './auth.models';

const TOKEN_KEY = 'arc-lnr-token';
const USER_KEY = 'arc-lnr-user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly rawHttp = new HttpClient(inject(HttpBackend));
  private readonly baseUrl = `${environment.backendBaseUrl}/auth`;

  get token(): string | null {
    return sessionStorage.getItem(TOKEN_KEY);
  }

  get user(): AuthUser | null {
    const saved = sessionStorage.getItem(USER_KEY);
    if (!saved) return null;
    try {
      return JSON.parse(saved) as AuthUser;
    } catch (error) {
      console.error('Stored user profile is invalid', error);
      this.clearSession();
      return null;
    }
  }

  login(username: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.baseUrl}/login`, { username, password }).pipe(
      tap((response) => this.saveSession(response))
    );
  }

  me(): Observable<{ user: AuthUser; roles: AppRole[] }> {
    return this.http.get<{ user: AuthUser; roles: AppRole[] }>(`${this.baseUrl}/me`).pipe(
      tap((response) => sessionStorage.setItem(USER_KEY, JSON.stringify({
        ...response.user,
        roles: response.roles
      })))
    );
  }

  refresh(): Observable<{ token: string; expiresIn: string }> {
    const token = this.token;
    if (!token) throw new Error('Cannot refresh without an active token');

    return this.rawHttp.post<{ token: string; expiresIn: string }>(
      `${this.baseUrl}/refresh`,
      {},
      { headers: { Authorization: `Bearer ${token}` } }
    ).pipe(tap((response) => sessionStorage.setItem(TOKEN_KEY, response.token)));
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/logout`, {}).pipe(
      tap(() => this.clearSession())
    );
  }

  clearSession(): void {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  updateSessionRoles(roles: AppRole[]): void {
    const user = this.user;
    if (!user) throw new Error('Cannot update roles without a signed-in user');
    sessionStorage.setItem(USER_KEY, JSON.stringify({ ...user, roles }));
  }

  private saveSession(response: LoginResponse): void {
    sessionStorage.setItem(TOKEN_KEY, response.token);
    sessionStorage.setItem(USER_KEY, JSON.stringify({
      ...response.user,
      roles: response.roles
    }));
  }
}
