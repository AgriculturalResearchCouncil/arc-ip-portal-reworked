import { config } from "../config";
import { HttpError } from "../errors";
import type { ArcIdentity } from "../types";
import { arcAuthFailure } from "./arcAuthErrors";
import { z } from "zod";

const directoryUserSchema = z.object({
  username: z.string().trim().min(1).max(255),
  name: z.string().trim().min(1).max(200),
  email: z.string().max(320).nullish(),
  department: z.string().nullish(),
  title: z.string().nullish(),
  phone: z.string().nullish()
});

export type DirectoryUser = z.infer<typeof directoryUserSchema>;

function endpoint(configuredPath: string): string {
  return new URL(configuredPath, config.ARC_AUTH_BASE_URL).toString();
}

async function request<T>(path: string, init?: RequestInit, parseJson = true): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.ARC_AUTH_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint(path), {
      ...init,
      signal: controller.signal,
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) }
    });
    if (!response.ok) {
      throw arcAuthFailure(response.status, path === config.ARC_AUTH_VALIDATE_PATH);
    }
    return parseJson ? await response.json() as T : undefined as T;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "ARC authentication service unavailable", "AUTH_UNAVAILABLE");
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeIdentity(data: unknown): ArcIdentity {
  const envelope = data && typeof data === "object" ? data as Record<string, unknown> : null;
  const candidate = (envelope?.user ?? envelope?.decoded ?? data) as Record<string, unknown> | null;
  if (!candidate || typeof candidate !== "object") throw new HttpError(401, "Invalid ARC identity", "invalid_identity");
  const subjectValue = candidate.subject ?? candidate.sub ?? candidate.userId ?? candidate.id ?? candidate.username ?? candidate.email;
  const emailValue = candidate.email ?? candidate.mail ?? candidate.userPrincipalName ?? candidate.username;
  const subject = typeof subjectValue === "string" || typeof subjectValue === "number" ? String(subjectValue) : "";
  const email = typeof emailValue === "string" ? emailValue.toLowerCase() : "";
  const nameValue = candidate.name ?? candidate.displayName ?? candidate.fullName ?? email;
  const name = typeof nameValue === "string" ? nameValue : "";
  if (!subject || !email || !name) {
    throw new HttpError(401, "Invalid ARC identity", "invalid_identity");
  }
  const stringArray = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  const optionalString = (value: unknown): string | null | undefined => typeof value === "string" ? value : null;
  const campus = optionalString(candidate.campus)?.trim();
  return {
    subject, email, name,
    firstName: optionalString(candidate.firstName),
    lastName: optionalString(candidate.lastName),
    department: optionalString(candidate.department),
    title: optionalString(candidate.title),
    campus: campus && campus.toLowerCase() !== "unknown" ? campus : null,
    roles: stringArray(candidate.roles), groups: stringArray(candidate.groups)
  };
}

export const arcAuthClient = {
  async searchUsers(search: string, authorization: string): Promise<{ users: DirectoryUser[]; truncated: boolean }> {
    const params = new URLSearchParams({ search });
    const response = await request<unknown>(`/api/users/search?${params}`, { headers: { authorization } });
    const parsed = z.object({
      success: z.literal(true),
      users: z.array(directoryUserSchema),
      truncated: z.boolean()
    }).safeParse(response);
    if (!parsed.success) throw new HttpError(502, "ARC Auth returned an invalid directory response", "arc_auth_error");
    return { users: parsed.data.users, truncated: parsed.data.truncated };
  },
  login(body: Record<string, unknown>): Promise<unknown> {
    return request(config.ARC_AUTH_LOGIN_PATH, {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  async me(token: string): Promise<unknown> {
    return request(config.ARC_AUTH_ME_PATH, { headers: { authorization: `Bearer ${token}` } });
  },
  identity(data: unknown): ArcIdentity {
    return normalizeIdentity(data);
  },
  refresh(body: Record<string, unknown>, authorization?: string): Promise<unknown> {
    return request(config.ARC_AUTH_REFRESH_PATH, {
      method: "POST",
      body: JSON.stringify(body),
      headers: authorization ? { authorization } : undefined
    });
  },
  async validate(token: string): Promise<ArcIdentity> {
    return normalizeIdentity(await request(config.ARC_AUTH_VALIDATE_PATH, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: "{}" }));
  },
  async health(): Promise<boolean> {
    await request(config.ARC_AUTH_HEALTH_PATH, undefined, false);
    return true;
  }
};
