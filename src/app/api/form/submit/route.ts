import { NextRequest, NextResponse } from "next/server";
import { createCipheriv } from "node:crypto";

/** Reject oversized bodies before doing any work. */
const MAX_BODY_BYTES = 256 * 1024;

/**
 * Confirms the caller holds a currently-valid registration approval token.
 *
 * The page runs the same lookup client-side, but that is UX only — without
 * this check the route would forward anything anyone posted.
 */
async function tokenIsValid(token: string): Promise<boolean> {
  const strapi = process.env.NEXT_PUBLIC_API_URL;
  if (!strapi || !token) return false;

  // This read currently works because the Public role can find
  // player-registrations. That permission also exposes every applicant's name,
  // email and phone, so when it is revoked this call needs a Strapi API token
  // sent as an Authorization header, or it will start refusing every valid
  // submission.

  const url =
    `${strapi}/api/player-registrations` +
    `?filters[uniqueToken][$eq]=${encodeURIComponent(token)}` +
    `&pagination[limit]=1`;

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return false;
    const body = await res.json();
    const record = Array.isArray(body?.data) ? body.data[0] : undefined;
    if (!record) return false;

    // Strapi keeps the record after the token lapses, so check the expiry too.
    const expiry = record.tokenExpiry ?? record.attributes?.tokenExpiry;
    if (!expiry) return false;
    return new Date(expiry).getTime() > Date.now();
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const SERVER_URL = process.env.SERVER_URL;
  const keyBase64 = process.env.ENCRYPTION_KEY;
  const ivBase64 = process.env.ENCRYPTION_IV;

  if (!SERVER_URL || !keyBase64 || !ivBase64) {
    return NextResponse.json({ detail: "Server configuration error." }, { status: 500 });
  }

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ detail: "Submission too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ detail: "Submission too large." }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ detail: "Invalid request body." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ detail: "Invalid request body." }, { status: 400 });
  }

  const { token, data } = body as { token?: unknown; data?: unknown };
  if (typeof token !== "string" || !data || typeof data !== "object" || Array.isArray(data)) {
    return NextResponse.json({ detail: "Invalid request body." }, { status: 400 });
  }

  if (!(await tokenIsValid(token))) {
    return NextResponse.json({ detail: "Invalid or expired registration link." }, { status: 403 });
  }

  let encrypted: string;
  try {
    const cipher = createCipheriv(
      "aes-256-cbc",
      Buffer.from(keyBase64, "base64"),
      Buffer.from(ivBase64, "base64"),
    );
    encrypted = Buffer.concat([
      cipher.update(JSON.stringify(data), "utf8"),
      cipher.final(),
    ]).toString("base64");
  } catch {
    return NextResponse.json({ detail: "Server configuration error." }, { status: 500 });
  }

  try {
    const backendRes = await fetch(`${SERVER_URL}/api/v1/form/submit-form`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: encrypted }),
      cache: "no-store",
    });
    const payload = await backendRes.json().catch(() => ({}));
    return NextResponse.json(payload, { status: backendRes.status });
  } catch {
    return NextResponse.json({ detail: "Failed to submit the form." }, { status: 502 });
  }
}
