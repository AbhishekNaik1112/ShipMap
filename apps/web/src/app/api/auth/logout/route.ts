import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookies } from "@/lib/auth0";
import { verifyCsrfOrigin } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookies(response, request);
  return response;
}
