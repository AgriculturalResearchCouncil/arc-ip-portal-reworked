import { HttpError } from "../errors";

export function arcAuthFailure(status: number, validationRequest = false): HttpError {
  if (status === 401) {
    return validationRequest
      ? new HttpError(401, "ARC authentication token expired or is invalid", "AUTH_EXPIRED")
      : new HttpError(401, "ARC authentication was rejected", "AUTH_INVALID");
  }
  return new HttpError(503, "ARC authentication service unavailable", "AUTH_UNAVAILABLE");
}
