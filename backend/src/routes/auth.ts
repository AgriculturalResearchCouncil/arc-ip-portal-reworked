import { Router } from "express";
import { z } from "zod";
import { arcAuthClient } from "../auth/arcAuthClient";
import { authenticate } from "../auth/middleware";
import { provisionIdentity } from "../auth/userRepository";
import { asyncHandler } from "../asyncHandler";
import { config } from "../config";
import { getPool, sql } from "../db/pool";
import { query } from "../db/query";
import { loginPhone } from "../auth/loginContact";
import { HttpError } from "../errors";
import { parseBody } from "../validation";
import type { AuthenticatedUser } from "../types";

const router = Router();

function authUser(user: AuthenticatedUser) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.name,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    department: user.department ?? null,
    title: user.title ?? null,
    roles: user.roles
  };
}

router.post("/login", asyncHandler(async (req, res) => {
  const body = parseBody(z.object({ username: z.string().trim().min(1), password: z.string().min(1) }), req.body);
  const response = await arcAuthClient.login(body) as Record<string, unknown>;
  if (!response || typeof response.token !== "string" || typeof response.expiresIn !== "string") {
    throw new HttpError(502, "ARC Auth returned an invalid login response", "arc_auth_error");
  }
  const identity = await arcAuthClient.validate(response.token);
  const user = await provisionIdentity(identity);
  let phone: string | null;
  try {
    phone = loginPhone(response, user.email);
  } catch (error) {
    console.error("ARC Auth contact could not be verified", error instanceof Error ? error.message : "Invalid contact");
    throw new HttpError(502, "ARC Auth returned inconsistent contact information", "arc_auth_error");
  }
  const updated = await query(
    "UPDATE dbo.users SET phone=@phone WHERE id=@id AND arcSubject=@subject AND isActive=1",
    (request) => request.input("phone", sql.NVarChar(100), phone).input("id", sql.Int, user.id)
      .input("subject", sql.NVarChar(255), identity.subject));
  if (!updated.rowsAffected[0]) throw new HttpError(502, "ARC Auth identity could not be matched to the user account", "arc_auth_error");
  res.json({ token: response.token, expiresIn: response.expiresIn, user: authUser(user), roles: user.roles });
}));

router.get("/me", authenticate, asyncHandler(async (req, res) => {
  const token = req.header("authorization")!.slice(7).trim();
  const identity = arcAuthClient.identity(await arcAuthClient.me(token));
  const localUser = await provisionIdentity(identity);
  const user = authUser(localUser);
  res.json({ user, roles: user.roles });
}));

router.post("/refresh", asyncHandler(async (req, res) => {
  const body = parseBody(z.record(z.string(), z.unknown()), req.body);
  res.json(await arcAuthClient.refresh(body, req.header("authorization")));
}));

router.post("/validate", authenticate, (req, res) => res.json({ valid: true, user: req.user }));
router.post("/logout", authenticate, (_req, res) => res.status(204).end());

router.get("/health", asyncHandler(async (_req, res) => {
  const results = await Promise.allSettled([arcAuthClient.health(), getPool()]);
  const auth = results[0].status === "fulfilled";
  const database = results[1].status === "fulfilled";
  res.status(auth && database ? 200 : 503).json({ status: auth && database ? "ok" : "degraded", auth, database, environment: config.NODE_ENV });
}));

export default router;
