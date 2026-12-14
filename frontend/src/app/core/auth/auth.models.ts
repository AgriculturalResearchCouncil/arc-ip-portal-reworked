export type AppRole =
  | 'USER'
  | 'MANAGER_IP'
  | 'IP_OFFICER'
  | 'SENIOR_MANAGER'
  | 'PATENT_ATTORNEY'
  | 'ADMIN'
  | 'SUPER_ADMIN';

export interface AuthUser {
  id: number;
  username?: string;
  email: string;
  displayName: string;
  firstName?: string | null;
  lastName?: string | null;
  department?: string | null;
  title?: string | null;
  campus?: string | null;
  roles: AppRole[];
}

export interface LoginResponse {
  token: string;
  expiresIn: string;
  user: AuthUser;
  roles: AppRole[];
}
