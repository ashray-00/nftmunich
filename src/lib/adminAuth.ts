import { NextRequest } from "next/server";

/**
 * Extracts the bearer token from a request, if present.
 *
 * Authorization itself happens in the backend, which verifies the signature
 * and re-reads the caller's role from Firestore on every request. These proxy
 * routes only check that a token was supplied, so an unauthenticated request
 * fails here instead of making a pointless round trip.
 */
export function bearerToken(request: NextRequest) {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  return { authorization, present: Boolean(token) };
}
