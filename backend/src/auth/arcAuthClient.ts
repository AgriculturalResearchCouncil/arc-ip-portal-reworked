import { config } from "../config";
import { HttpError } from "../errors";
import type { ArcIdentity } from "../types";
import { arcAuthFailure } from "./arcAuthErrors";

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
  return {
    subject, email, name,
    firstName: optionalString(candidate.firstName),
    lastName: optionalString(candidate.lastName),
    department: optionalString(candidate.department),
    title: optionalString(candidate.title),
    roles: stringArray(candidate.roles), groups: stringArray(candidate.groups)
  };
}

export const arcAuthClient = {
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
