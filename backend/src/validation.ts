import { z } from "zod";
import { HttpError } from "./errors";

export function parseBody<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "), "validation_error");
  return parsed.data as z.infer<T>;
}

export const idSchema = z.coerce.number().int().positive();
export const nonEmptyString = z.string().trim().min(1).max(4000);
