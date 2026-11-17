import { config } from "../config.js";
import { HttpError } from "./http.js";

export async function callMl<T>(path: string, body: unknown, timeoutMs = 5000): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${config.mlServiceUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-token": config.internalToken },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch {
    throw new HttpError(503, "The presence service is unavailable right now");
  }
  if (!response.ok) throw new HttpError(502, "The presence service returned an error");
  return (await response.json()) as T;
}
