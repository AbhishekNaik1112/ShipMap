import { NextRequest, NextResponse } from "next/server";
import {
  AUTH0_TX_COOKIE,
  TX_MAX_AGE_SECONDS,
  generatePkcePair,
  generateRandomToken,
  isAuth0Configured,
  isSecureCookieRequest,
  normalizeAuth0Domain,
  resolveAuth0RedirectUri,
  sealEncryptedCookie,
  type Auth0TxPayload,
} from "@/lib/auth0";
import {
  applyRateLimitHeaders,
  rateLimitAuth,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const CONNECTION_RE = /^[a-z0-9-]+$/;
const SAFE_RETURN_TO_RE = /^\/(?![/\\])[^\x00-\x1f\x7f\\]*$/;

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
  const secret = (process.env.AUTH0_SECRET ?? "").trim();
  if (!domain || !clientId || !secret) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: "auth0_unconfigured" }, { status: 503 }),
      rateLimit
    );
  }

  const connectionParam = request.nextUrl.searchParams.get("connection")?.trim() ?? "";
  if (connectionParam && !CONNECTION_RE.test(connectionParam)) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: "invalid_connection" }, { status: 400 }),
      rateLimit
    );
  }

  const rawReturnTo = request.nextUrl.searchParams.get("returnTo") ?? "/";
  const returnTo = SAFE_RETURN_TO_RE.test(rawReturnTo) ? rawReturnTo : "/";

  const state = generateRandomToken(32);
  const nonce = generateRandomToken(32);
  const { codeVerifier, codeChallenge } = await generatePkcePair();

  const txPayload: Auth0TxPayload = {
    state,
    codeVerifier,
    nonce,
    returnTo,
    exp: Date.now() + TX_MAX_AGE_SECONDS * 1000,
  };

  const sealedTx = await sealEncryptedCookie(txPayload, AUTH0_TX_COOKIE, secret);
  const redirectUri = resolveAuth0RedirectUri(request);

  const authorizeUrl = new URL(`https://${domain}/authorize`);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("scope", "openid profile email");
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("nonce", nonce);
  authorizeUrl.searchParams.set("code_challenge", codeChallenge);
  authorizeUrl.searchParams.set("code_challenge_method", "S256");
  if (connectionParam) {
    authorizeUrl.searchParams.set("connection", connectionParam);
  }

  const response = NextResponse.redirect(authorizeUrl.toString(), 302);
  response.cookies.set(AUTH0_TX_COOKIE, sealedTx, {
    httpOnly: true,
    secure: isSecureCookieRequest(request),
    sameSite: "lax",
    path: "/api/auth",
    maxAge: TX_MAX_AGE_SECONDS,
  });

  return applyRateLimitHeaders(response, rateLimit);
}
