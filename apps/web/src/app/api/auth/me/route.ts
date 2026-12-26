import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, isAuth0Configured } from "@/lib/auth0";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const configured = isAuth0Configured();
  if (!configured) {
    return NextResponse.json(
      { configured: false, authenticated: false, user: null },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      { configured: true, authenticated: false, user: null },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  return NextResponse.json(
    {
      configured: true,
      authenticated: true,
      user: {
        sub: user.sub,
        email: user.email,
        name: user.name,
        picture: user.picture,
        role: user.role,
      },
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
