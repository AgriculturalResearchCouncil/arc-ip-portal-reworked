export type UserRole = "USER" | "MANAGER_IP" | "SENIOR_MANAGER" | "PATENT_ATTORNEY" | "ADMIN";

export interface ArcIdentity {
  subject: string;
  email: string;
  name: string;
  firstName?: string | null;
  lastName?: string | null;
  department?: string | null;
  title?: string | null;
  campus?: string | null;
  roles: string[];
  groups: string[];
}

export interface AuthenticatedUser extends ArcIdentity {
  id: number;
  roles: UserRole[];
  isActive: boolean;
}

export function hasRole(user: Pick<AuthenticatedUser, "roles">, role: UserRole): boolean {
  return user.roles.includes(role);
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      requestId?: string;
    }
  }
}
