import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const SERVER_URL = process.env.SERVER_URL;
  if (!SERVER_URL) {
    return NextResponse.json({ detail: "Server configuration error." }, { status: 500 });
  }

  const authorization = req.headers.get("authorization");
  if (!authorization) {
    return NextResponse.json({ detail: "Missing authorization header." }, { status: 401 });
  }

  try {
    const res = await fetch(`${SERVER_URL}/api/v1/admin/logout`, {
      method: "POST",
      headers: { authorization },
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Failed to contact authentication server." }, { status: 502 });
  }
}
