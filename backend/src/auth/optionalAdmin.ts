import type { RequestHandler } from "express";
import { HttpError } from "../errors";
import { hasRole } from "../types";

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, "Authentication required", "unauthorized"));
  if (!hasRole(req.user, "ADMIN")) return next(new HttpError(403, "Administrator role required", "forbidden"));
  next();
};
