"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.arcAuthClient = void 0;
const config_1 = require("../config");
const errors_1 = require("../errors");
const arcAuthErrors_1 = require("./arcAuthErrors");
const zod_1 = require("zod");
const directoryUserSchema = zod_1.z.object({
    username: zod_1.z.string().trim().min(1).max(255),
    name: zod_1.z.string().trim().min(1).max(200),
    email: zod_1.z.string().max(320).nullish(),
    department: zod_1.z.string().nullish(),
    title: zod_1.z.string().nullish(),
    phone: zod_1.z.string().nullish()
});
function endpoint(configuredPath) {
    return new URL(configuredPath, config_1.config.ARC_AUTH_BASE_URL).toString();
}
async function request(path, init, parseJson = true) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config_1.config.ARC_AUTH_TIMEOUT_MS);
    try {
        const response = await fetch(endpoint(path), {
            ...init,
            signal: controller.signal,
            headers: { "content-type": "application/json", ...(init?.headers ?? {}) }
        });
        if (!response.ok) {
            throw (0, arcAuthErrors_1.arcAuthFailure)(response.status, path === config_1.config.ARC_AUTH_VALIDATE_PATH);
        }
        return parseJson ? await response.json() : undefined;
    }
    catch (error) {
        if (error instanceof errors_1.HttpError)
            throw error;
        throw new errors_1.HttpError(503, "ARC authentication service unavailable", "AUTH_UNAVAILABLE");
    }
    finally {
        clearTimeout(timeout);
    }
}
function normalizeIdentity(data) {
    const envelope = data && typeof data === "object" ? data : null;
    const candidate = (envelope?.user ?? envelope?.decoded ?? data);
    if (!candidate || typeof candidate !== "object")
        throw new errors_1.HttpError(401, "Invalid ARC identity", "invalid_identity");
    const subjectValue = candidate.subject ?? candidate.sub ?? candidate.userId ?? candidate.id ?? candidate.username ?? candidate.email;
    const emailValue = candidate.email ?? candidate.mail ?? candidate.userPrincipalName ?? candidate.username;
    const subject = typeof subjectValue === "string" || typeof subjectValue === "number" ? String(subjectValue) : "";
    const email = typeof emailValue === "string" ? emailValue.toLowerCase() : "";
    const nameValue = candidate.name ?? candidate.displayName ?? candidate.fullName ?? email;
    const name = typeof nameValue === "string" ? nameValue : "";
    if (!subject || !email || !name) {
        throw new errors_1.HttpError(401, "Invalid ARC identity", "invalid_identity");
    }
    const stringArray = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
    const optionalString = (value) => typeof value === "string" ? value : null;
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
exports.arcAuthClient = {
    async searchUsers(search, authorization) {
        const params = new URLSearchParams({ search });
        const response = await request(`/api/users/search?${params}`, { headers: { authorization } });
        const parsed = zod_1.z.object({
            success: zod_1.z.literal(true),
            users: zod_1.z.array(directoryUserSchema),
            truncated: zod_1.z.boolean()
        }).safeParse(response);
        if (!parsed.success)
            throw new errors_1.HttpError(502, "ARC Auth returned an invalid directory response", "arc_auth_error");
        return { users: parsed.data.users, truncated: parsed.data.truncated };
    },
    login(body) {
        return request(config_1.config.ARC_AUTH_LOGIN_PATH, {
            method: "POST",
            body: JSON.stringify(body)
        });
    },
    async me(token) {
        return request(config_1.config.ARC_AUTH_ME_PATH, { headers: { authorization: `Bearer ${token}` } });
    },
    identity(data) {
        return normalizeIdentity(data);
    },
    refresh(body, authorization) {
        return request(config_1.config.ARC_AUTH_REFRESH_PATH, {
            method: "POST",
            body: JSON.stringify(body),
            headers: authorization ? { authorization } : undefined
        });
    },
    async validate(token) {
        return normalizeIdentity(await request(config_1.config.ARC_AUTH_VALIDATE_PATH, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: "{}" }));
    },
    async health() {
        await request(config_1.config.ARC_AUTH_HEALTH_PATH, undefined, false);
        return true;
    }
};
