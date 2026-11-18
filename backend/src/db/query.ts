import type { Request, IResult } from "mssql";
import { getPool } from "./pool";

export async function query<T = Record<string, unknown>>(
  statement: string,
  bind?: (request: Request) => Request
): Promise<IResult<T>> {
  const pool = await getPool();
  const request = pool.request();
  return (bind ? bind(request) : request).query<T>(statement);
}

export function bindValues(request: Request, values: Record<string, unknown>): Request {
  for (const [name, value] of Object.entries(values)) request.input(name, value);
  return request;
}
