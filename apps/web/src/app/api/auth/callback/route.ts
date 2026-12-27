import { NextRequest, NextResponse } from "next/server";
import {
  AUTH0_TX_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  extractRolesFromClaims,
  isAuth0Configured,
  isSecureCookieRequest,
  normalizeAuth0Domain,
  parseCookieHeader,
  resolveAuth0RedirectUri,
  resolveUserRole,
  setSessionCookies,
  unsealEncryptedCookie,
  verifyAuth0IdToken,
  type Auth0SessionUser,
  type Auth0TxPayload,
} from "@/lib/auth0";
import { d1Execute, isD1Configured } from "@/lib/d1-client";
import {
  applyRateLimitHeaders,
  rateLimitAuth,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const SAFE_RETURN_TO_RE = /^\/(?![/\\])[^\x00-\x1f\x7f\\]*$/;

function clearTxCookie(response: NextResponse, request: Request): void {
  response.cookies.set(AUTH0_TX_COOKIE, "", {
    httpOnly: true,
    secure: isSecureCookieRequest(request),
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 0,
  });
}

interface TokenEndpointResponse {
  access_token?: unknown;
  id_token?: unknown;
  token_type?: unknown;
}

export async function GET(request: NextRequest) {
  const rateLimit = await rateLimitAuth(request);
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit);
  }

  if (!isAuth0Configured()) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: "auth0_unconfigured" }, { status: 503 }),
      rateLimit
    );
  }

  const domain = normalizeAuth0Domain(process.env.AUTH0_DOMAIN);
  const clientId = (process.env.AUTH0_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.AUTH0_CLIENT_SECRET ?? "").trim();
  const secret = (process.env.AUTH0_SECRET ?? "").trim();
  if (!domain || !clientId || !clientSecret || !secret) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: "auth0_unconfigured" }, { status: 503 }),
      rateLimit
    );
  }

  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    const res = NextResponse.json(
      { error: "oauth_error", detail: oauthError },
      { status: 400 }
    );
    clearTxCookie(res, request);
    return applyRateLimitHeaders(res, rateLimit);
  }

  const code = request.nextUrl.searchParams.get("code")?.trim() ?? "";
  const state = request.nextUrl.searchParams.get("state")?.trim() ?? "";
  const txCookieToken =
    request.cookies.get(AUTH0_TX_COOKIE)?.value ??
    parseCookieHeader(request.headers.get("cookie")).get(AUTH0_TX_COOKIE);

  const tx = await unsealEncryptedCookie<Auth0TxPayload>(
    txCookieToken,
    AUTH0_TX_COOKIE,
    secret
  );

  if (!tx || !code || !state || tx.state !== state) {
    const res = NextResponse.json({ error: "invalid_oauth_state" }, { status: 400 });
    clearTxCookie(res, request);
    return applyRateLimitHeaders(res, rateLimit);
  }

  const redirectUri = resolveAuth0RedirectUri(request);
  let tokenPayload: TokenEndpointResponse | null = null;
  try {
    const tokenRes = await fetch(`https://${domain}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code,
        code_verifier: tx.codeVerifier,
        redirect_uri: redirectUri,
      }),
      cache: "no-store",
    });

    if (!tokenRes.ok) {
      const res = NextResponse.json(
        { error: "token_exchange_failed" },
        { status: 401 }
      );
      clearTxCookie(res, request);
      return applyRateLimitHeaders(res, rateLimit);
    }

    tokenPayload = (await tokenRes.json().catch(() => null)) as TokenEndpointResponse | null;
  } catch {
    const res = NextResponse.json(
      { error: "token_exchange_failed" },
      { status: 401 }
    );
    clearTxCookie(res, request);
    return applyRateLimitHeaders(res, rateLimit);
  }

  if (!tokenPayload) {
    const res = NextResponse.json(
      { error: "token_exchange_failed" },
      { status: 401 }
    );
    clearTxCookie(res, request);
    return applyRateLimitHeaders(res, rateLimit);
  }

  const idToken =
    typeof tokenPayload.id_token === "string" && tokenPayload.id_token.length > 0
      ? tokenPayload.id_token
      : null;
  const accessToken =
    typeof tokenPayload.access_token === "string" && tokenPayload.access_token.length > 0
      ? tokenPayload.access_token
      : null;

  let idClaims: Record<string, unknown> | null = null;
  if (idToken) {
    try {
      idClaims = await verifyAuth0IdToken(idToken, tx.nonce);
    } catch {
      const res = NextResponse.json(
        { error: "invalid_id_token" },
        { status: 401 }
      );
      clearTxCookie(res, request);
      return applyRateLimitHeaders(res, rateLimit);
    }
  } else if (!accessToken) {
    const res = NextResponse.json(
      { error: "missing_tokens" },
      { status: 401 }
    );
    clearTxCookie(res, request);
    return applyRateLimitHeaders(res, rateLimit);
  }

  let userinfoClaims: Record<string, unknown> = {};
  const needsUserinfo =
    !idClaims ||
    typeof idClaims.email !== "string" ||
    typeof idClaims.name !== "string";

  if (accessToken && needsUserinfo) {
    try {
      const userinfoRes = await fetch(`https://${domain}/userinfo`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (userinfoRes.ok) {
        const parsed = (await userinfoRes.json().catch(() => null)) as Record<
          string,
          unknown
        > | null;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          if (
            idClaims?.sub &&
            typeof parsed.sub === "string" &&
            parsed.sub !== idClaims.sub
          ) {
            const res = NextResponse.json(
              { error: "userinfo_subject_mismatch" },
              { status: 401 }
            );
            clearTxCookie(res, request);
            return applyRateLimitHeaders(res, rateLimit);
          }
          userinfoClaims = parsed;
        }
      }
    } catch {
      // Supplementing profile via /userinfo is best-effort when id_token already verified
    }
  }

  const mergedClaims: Record<string, unknown> = {
    ...userinfoClaims,
    ...(idClaims ?? {}),
  };

  const sub =
    typeof mergedClaims.sub === "string" && mergedClaims.sub.trim()
      ? mergedClaims.sub.trim()
      : null;

  if (!sub) {
    const res = NextResponse.json({ error: "missing_subject" }, { status: 401 });
    clearTxCookie(res, request);
    return applyRateLimitHeaders(res, rateLimit);
  }

  const email =
    typeof mergedClaims.email === "string" && mergedClaims.email.trim()
      ? mergedClaims.email.trim()
      : null;
  const emailVerified =
    typeof mergedClaims.email_verified === "boolean"
      ? mergedClaims.email_verified
      : undefined;
  const name =
    typeof mergedClaims.name === "string" && mergedClaims.name.trim()
      ? mergedClaims.name.trim()
      : null;
  const picture =
    typeof mergedClaims.picture === "string" && mergedClaims.picture.trim()
      ? mergedClaims.picture.trim()
      : null;

  const roles = extractRolesFromClaims(mergedClaims);
  const role = resolveUserRole(email, emailVerified, roles);

  if (isD1Configured()) {
    try {
      const nowIso = new Date().toISOString();
      await d1Execute(
        `INSERT INTO auth_users (sub, email, name, picture, role, created_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(sub) DO UPDATE SET
           email = COALESCE(excluded.email, auth_users.email),
           name = COALESCE(excluded.name, auth_users.name),
           picture = COALESCE(excluded.picture, auth_users.picture),
           role = excluded.role,
           last_login_at = excluded.last_login_at`,
        [sub, email, name, picture, role, nowIso, nowIso]
      );
    } catch {
      const externalOrigin = new URL(redirectUri).origin;
      const errUrl = new URL("/?auth_error=storage_unavailable", externalOrigin);
      const errResponse = NextResponse.redirect(errUrl.toString(), 302);
      clearTxCookie(errResponse, request);
      return applyRateLimitHeaders(errResponse, rateLimit);
    }
  }

  const nowMs = Date.now();
  const sessionUser: Auth0SessionUser = {
    sub,
    email,
    emailVerified,
    name,
    picture,
    roles,
    role,
    iat: nowMs,
    exp: nowMs + SESSION_MAX_AGE_SECONDS * 1000,
  };

  const safeReturnTo = SAFE_RETURN_TO_RE.test(tx.returnTo) ? tx.returnTo : "/";
  const externalOrigin = new URL(redirectUri).origin;
  let redirectTarget: URL;
  try {
    redirectTarget = new URL(safeReturnTo, externalOrigin);
    if (redirectTarget.origin !== externalOrigin) {
      redirectTarget = new URL("/", externalOrigin);
    }
  } catch {
    redirectTarget = new URL("/", externalOrigin);
  }

  const response = NextResponse.redirect(redirectTarget.toString(), 302);
  await setSessionCookies(response, sessionUser, request);
  clearTxCookie(response, request);

  return applyRateLimitHeaders(response, rateLimit);
}
