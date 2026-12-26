import type { NextResponse } from "next/server";
import { isValidHostHeader, normalizeBaseUrl, parseForwardedProto } from "./security";

export const AUTH0_TX_COOKIE = "shipmap_auth0_tx";
export const AUTH0_SESSION_COOKIE = "shipmap_auth0_session";
export const AUTH0_HINT_COOKIE = "shipmap_auth_hint";

export const TX_MAX_AGE_SECONDS = 600;
export const SESSION_MAX_AGE_SECONDS = 604_800;

export type Auth0UserRole = "learner" | "admin";

export interface Auth0SessionUser {
  sub: string;
  email: string | null;
  emailVerified?: boolean;
  name: string | null;
  picture: string | null;
  roles: string[];
  role: Auth0UserRole;
  iat: number;
  exp: number;
}

export interface Auth0TxPayload {
  state: string;
  codeVerifier: string;
  nonce: string;
  returnTo: string;
  exp: number;
}

export interface Auth0ConfigStatus {
  configured: boolean;
  hasDomain: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasSecret: boolean;
  hasBaseUrl: boolean;
  adminEmailsCount: number;
}

export type AdminAuthResult =
  | { ok: true; user: Auth0SessionUser }
  | {
      ok: false;
      status: 401 | 403;
      error: "unauthenticated" | "forbidden";
      user?: Auth0SessionUser;
    };

export interface JwksKey {
  kid?: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

export interface VerifyIdTokenOptions {
  domain?: string;
  clientId?: string;
  nowSeconds?: number;
  jwks?: { keys: JwksKey[] };
  fetchJwks?: (jwksUrl: string) => Promise<{ keys: JwksKey[] }>;
}

const BARE_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: false });

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const jwksCache = new Map<string, { keys: JwksKey[]; fetchedAt: number }>();

export function resetJwksCache(): void {
  jwksCache.clear();
}

export function normalizeAuth0Domain(raw?: string | null): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\s/?#@:\\]/.test(trimmed)) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (!BARE_HOSTNAME_RE.test(lower)) {
    return null;
  }
  return lower;
}

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0 && entry.includes("@"));
}

export function isAuth0Configured(): boolean {
  const domain = normalizeAuth0Domain(process.env.AUTH0_DOMAIN);
  const clientId = (process.env.AUTH0_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.AUTH0_CLIENT_SECRET ?? "").trim();
  const secret = (process.env.AUTH0_SECRET ?? "").trim();
  return Boolean(domain && clientId && clientSecret && secret);
}

export function getAuth0ConfigStatus(): Auth0ConfigStatus {
  const hasDomain = normalizeAuth0Domain(process.env.AUTH0_DOMAIN) !== null;
  const hasClientId = (process.env.AUTH0_CLIENT_ID ?? "").trim().length > 0;
  const hasClientSecret = (process.env.AUTH0_CLIENT_SECRET ?? "").trim().length > 0;
  const hasSecret = (process.env.AUTH0_SECRET ?? "").trim().length > 0;
  const hasBaseUrl = normalizeBaseUrl(process.env.AUTH0_BASE_URL) !== null;
  const adminEmailsCount = getAdminEmails().length;
  return {
    configured: hasDomain && hasClientId && hasClientSecret && hasSecret,
    hasDomain,
    hasClientId,
    hasClientSecret,
    hasSecret,
    hasBaseUrl,
    adminEmailsCount,
  };
}

export function resolveAuth0RedirectUri(request: Request): string {
  const baseUrl = normalizeBaseUrl(process.env.AUTH0_BASE_URL);
  if (baseUrl) {
    return `${baseUrl}/api/auth/callback`;
  }

  let requestOrigin = "http://localhost:3000";
  let requestProto: "http" | "https" = "http";
  try {
    const reqUrl = new URL(request.url);
    if (reqUrl.protocol === "http:" || reqUrl.protocol === "https:") {
      requestOrigin = reqUrl.origin;
      requestProto = reqUrl.protocol === "https:" ? "https" : "http";
    }
  } catch {
    // Fallback to localhost origin
  }

  const forwardedProto = parseForwardedProto(request.headers.get("x-forwarded-proto"));
  const hostHeader = request.headers.get("host");
  if (
    forwardedProto !== "invalid" &&
    hostHeader &&
    hostHeader.trim() !== "" &&
    isValidHostHeader(hostHeader)
  ) {
    const proto = forwardedProto ?? requestProto;
    const derivedOrigin = normalizeBaseUrl(`${proto}://${hostHeader.trim()}`);
    if (derivedOrigin) {
      return `${derivedOrigin}/api/auth/callback`;
    }
  }

  return `${requestOrigin}/api/auth/callback`;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(input: string): Uint8Array<ArrayBuffer> | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function generateRandomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function computeS256Challenge(codeVerifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(codeVerifier));
  return base64UrlEncode(new Uint8Array(digest));
}

export async function generatePkcePair(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  const codeVerifier = generateRandomToken(32);
  const codeChallenge = await computeS256Challenge(codeVerifier);
  return { codeVerifier, codeChallenge };
}

async function deriveAesGcmKey(
  secret: string,
  usage: "encrypt" | "decrypt"
): Promise<CryptoKey> {
  if (!secret || secret.trim().length === 0) {
    throw new Error("AUTH0_SECRET must not be empty.");
  }
  const keyMaterial = await crypto.subtle.digest("SHA-256", textEncoder.encode(secret));
  return crypto.subtle.importKey(
    "raw",
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    [usage]
  );
}

export async function sealEncryptedCookie(
  payload: unknown,
  purpose: string,
  secret: string
): Promise<string> {
  const key = await deriveAesGcmKey(secret, "encrypt");
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = textEncoder.encode(JSON.stringify(payload));
  const aad = textEncoder.encode(purpose);

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    plaintext
  );

  const cipherBytes = new Uint8Array(encrypted);
  const combined = new Uint8Array(iv.length + cipherBytes.length);
  combined.set(iv, 0);
  combined.set(cipherBytes, iv.length);
  return base64UrlEncode(combined);
}

export async function unsealEncryptedCookie<T extends { exp?: number }>(
  token: string | undefined | null,
  purpose: string,
  secret: string
): Promise<T | null> {
  if (!token || !secret || !purpose) {
    return null;
  }
  const raw = base64UrlDecode(token);
  if (!raw || raw.length < 12 + 16) {
    return null;
  }

  const iv = raw.slice(0, 12);
  const ciphertext = raw.slice(12);
  const aad = textEncoder.encode(purpose);

  try {
    const key = await deriveAesGcmKey(secret, "decrypt");
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      key,
      ciphertext
    );
    const parsed = JSON.parse(textDecoder.decode(decrypted)) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const candidate = parsed as T;
    if (typeof candidate.exp === "number" && candidate.exp < Date.now()) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

async function deriveHmacKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.trim().length === 0) {
    throw new Error("HMAC secret must not be empty.");
  }
  return crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signHmacToken(payload: string, secret: string): Promise<string> {
  const key = await deriveHmacKey(secret);
  const payloadB64 = base64UrlEncode(textEncoder.encode(payload));
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(payloadB64)
  );
  return `${payloadB64}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function verifyHmacToken(
  token: string | undefined | null,
  secret: string
): Promise<string | null> {
  if (!token || !secret) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return null;
  }
  const sigBytes = base64UrlDecode(sigB64);
  const payloadBytes = base64UrlDecode(payloadB64);
  if (!sigBytes || !payloadBytes) {
    return null;
  }
  try {
    const key = await deriveHmacKey(secret);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      textEncoder.encode(payloadB64)
    );
    if (!valid) {
      return null;
    }
    return textDecoder.decode(payloadBytes);
  } catch {
    return null;
  }
}

function decodeJwtPart(segment: string): Record<string, unknown> | null {
  const bytes = base64UrlDecode(segment);
  if (!bytes) {
    return null;
  }
  try {
    const parsed = JSON.parse(textDecoder.decode(bytes)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function loadJwksKeys(
  jwksUrl: string,
  options?: VerifyIdTokenOptions,
  forceRefresh = false
): Promise<JwksKey[]> {
  if (options?.jwks) {
    return Array.isArray(options.jwks.keys) ? options.jwks.keys : [];
  }
  if (options?.fetchJwks) {
    const fetched = await options.fetchJwks(jwksUrl);
    return Array.isArray(fetched?.keys) ? fetched.keys : [];
  }

  const cached = jwksCache.get(jwksUrl);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cached.keys;
  }

  const response = await fetch(jwksUrl, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to fetch Auth0 JWKS (${response.status})`);
  }
  const body = (await response.json()) as { keys?: JwksKey[] };
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  jwksCache.set(jwksUrl, { keys, fetchedAt: Date.now() });
  return keys;
}

function findMatchingRsaKey(keys: JwksKey[], kid?: string): JwksKey | null {
  for (const key of keys) {
    if (key.kty !== "RSA") {
      continue;
    }
    if (key.use && key.use !== "sig") {
      continue;
    }
    if (key.alg && key.alg !== "RS256") {
      continue;
    }
    if (kid && key.kid !== kid) {
      continue;
    }
    if (typeof key.n === "string" && typeof key.e === "string") {
      return key;
    }
  }
  return null;
}

export async function verifyAuth0IdToken(
  idToken: string,
  expectedNonce: string,
  options?: VerifyIdTokenOptions
): Promise<Record<string, unknown>> {
  if (!idToken || typeof idToken !== "string") {
    throw new Error("Missing id_token");
  }
  if (!expectedNonce || typeof expectedNonce !== "string") {
    throw new Error("Missing expected nonce");
  }

  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed id_token JWT");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    throw new Error("Malformed id_token JWT segments");
  }

  const header = decodeJwtPart(headerB64);
  const payload = decodeJwtPart(payloadB64);
  const sigBytes = base64UrlDecode(sigB64);
  if (!header || !payload || !sigBytes) {
    throw new Error("Failed to decode id_token");
  }

  if (header.alg !== "RS256") {
    throw new Error("Unsupported id_token algorithm");
  }

  const domain = normalizeAuth0Domain(options?.domain ?? process.env.AUTH0_DOMAIN);
  const clientId = (options?.clientId ?? process.env.AUTH0_CLIENT_ID ?? "").trim();
  if (!domain || !clientId) {
    throw new Error("Auth0 domain or clientId not configured for id_token verification");
  }

  const expectedIssuer = `https://${domain}/`;
  if (payload.iss !== expectedIssuer) {
    throw new Error("id_token issuer mismatch");
  }

  const aud = payload.aud;
  if (typeof aud === "string") {
    if (aud !== clientId) {
      throw new Error("id_token audience mismatch");
    }
  } else if (Array.isArray(aud)) {
    if (!aud.includes(clientId)) {
      throw new Error("id_token audience array missing clientId");
    }
    if (aud.length > 1 && payload.azp !== clientId) {
      throw new Error("id_token azp mismatch");
    }
  } else {
    throw new Error("id_token missing audience");
  }

  if (payload.nonce !== expectedNonce) {
    throw new Error("id_token nonce mismatch");
  }

  if (typeof payload.sub !== "string" || payload.sub.trim().length === 0) {
    throw new Error("id_token missing sub");
  }

  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    throw new Error("id_token missing exp");
  }
  if (payload.exp <= nowSeconds) {
    throw new Error("id_token expired");
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSeconds + 60) {
    throw new Error("id_token not yet valid");
  }

  const kid = typeof header.kid === "string" ? header.kid : undefined;
  const jwksUrl = `https://${domain}/.well-known/jwks.json`;
  let keys = await loadJwksKeys(jwksUrl, options, false);
  let matchingKey = findMatchingRsaKey(keys, kid);

  if (!matchingKey && !options?.jwks && !options?.fetchJwks) {
    keys = await loadJwksKeys(jwksUrl, options, true);
    matchingKey = findMatchingRsaKey(keys, kid);
  }

  if (!matchingKey || !matchingKey.n || !matchingKey.e) {
    throw new Error("No matching JWKS RSA key for id_token");
  }

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "RSA",
      n: matchingKey.n,
      e: matchingKey.e,
      alg: "RS256",
      ext: true,
    },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );

  const signingInput = textEncoder.encode(`${headerB64}.${payloadB64}`);
  const verified = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    sigBytes,
    signingInput
  );

  if (!verified) {
    throw new Error("id_token signature verification failed");
  }

  return payload;
}

export function extractRolesFromClaims(claims: Record<string, unknown>): string[] {
  const customClaim = (process.env.AUTH0_ROLES_CLAIM ?? "").trim();
  const claimKeys = [
    ...(customClaim ? [customClaim] : []),
    "https://shipmap.dev/roles",
    "roles",
  ];

  const collected = new Set<string>();
  for (const key of claimKeys) {
    const raw = claims[key];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === "string" && item.trim()) {
          collected.add(item.trim().toLowerCase());
        }
      }
    } else if (typeof raw === "string" && raw.trim()) {
      for (const part of raw.split(",")) {
        const trimmed = part.trim().toLowerCase();
        if (trimmed) {
          collected.add(trimmed);
        }
      }
    }
  }
  return Array.from(collected);
}

export function resolveUserRole(
  email: string | null,
  emailVerified: boolean | undefined,
  roles: string[]
): Auth0UserRole {
  if (roles.includes("admin")) {
    return "admin";
  }
  if (email && emailVerified === true) {
    const adminEmails = getAdminEmails();
    if (adminEmails.includes(email.toLowerCase())) {
      return "admin";
    }
  }
  return "learner";
}

export function parseCookieHeader(cookieHeader: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) {
    return map;
  }
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = pair.slice(0, eqIndex).trim();
    const rawVal = pair.slice(eqIndex + 1).trim();
    if (!key) {
      continue;
    }
    try {
      map.set(key, decodeURIComponent(rawVal));
    } catch {
      map.set(key, rawVal);
    }
  }
  return map;
}

function normalizeSessionUser(raw: Auth0SessionUser): Auth0SessionUser | null {
  if (!raw || typeof raw.sub !== "string" || raw.sub.trim().length === 0) {
    return null;
  }
  const roles = Array.isArray(raw.roles)
    ? raw.roles.filter((r): r is string => typeof r === "string").map((r) => r.toLowerCase())
    : [];
  const email = typeof raw.email === "string" && raw.email.trim() ? raw.email.trim() : null;
  const emailVerified =
    typeof raw.emailVerified === "boolean" ? raw.emailVerified : undefined;
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : null;
  const picture =
    typeof raw.picture === "string" && raw.picture.trim() ? raw.picture.trim() : null;
  const role: Auth0UserRole =
    raw.role === "admin" || roles.includes("admin") ? "admin" : "learner";
  return {
    sub: raw.sub,
    email,
    emailVerified,
    name,
    picture,
    roles,
    role,
    iat: typeof raw.iat === "number" ? raw.iat : 0,
    exp: typeof raw.exp === "number" ? raw.exp : 0,
  };
}

export async function getSessionFromRequest(
  request: Request
): Promise<Auth0SessionUser | null> {
  if (!isAuth0Configured()) {
    return null;
  }
  const secret = (process.env.AUTH0_SECRET ?? "").trim();
  const cookiesMap = parseCookieHeader(request.headers.get("cookie"));
  const token = cookiesMap.get(AUTH0_SESSION_COOKIE);
  if (!token) {
    return null;
  }
  const unsealed = await unsealEncryptedCookie<Auth0SessionUser>(
    token,
    AUTH0_SESSION_COOKIE,
    secret
  );
  if (!unsealed) {
    return null;
  }
  return normalizeSessionUser(unsealed);
}

export async function getSessionFromCookies(): Promise<Auth0SessionUser | null> {
  if (!isAuth0Configured()) {
    return null;
  }
  const secret = (process.env.AUTH0_SECRET ?? "").trim();
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH0_SESSION_COOKIE)?.value;
    if (!token) {
      return null;
    }
    const unsealed = await unsealEncryptedCookie<Auth0SessionUser>(
      token,
      AUTH0_SESSION_COOKIE,
      secret
    );
    if (!unsealed) {
      return null;
    }
    return normalizeSessionUser(unsealed);
  } catch {
    return null;
  }
}

export async function getSessionUser(
  request?: Request
): Promise<Auth0SessionUser | null> {
  if (request) {
    return getSessionFromRequest(request);
  }
  return getSessionFromCookies();
}

export async function requireAdminSession(
  request?: Request
): Promise<AdminAuthResult> {
  if (!isAuth0Configured()) {
    return { ok: false, status: 401, error: "unauthenticated" };
  }
  const user = await getSessionUser(request);
  if (!user) {
    return { ok: false, status: 401, error: "unauthenticated" };
  }

  const adminEmails = getAdminEmails();
  const isAllowlistedEmail =
    Boolean(user.email) &&
    user.emailVerified === true &&
    adminEmails.includes(user.email!.toLowerCase());
  const hasAdminRole = user.roles.includes("admin") || user.role === "admin";

  if (!isAllowlistedEmail && !hasAdminRole) {
    return { ok: false, status: 403, error: "forbidden", user };
  }

  return {
    ok: true,
    user: {
      ...user,
      role: "admin",
    },
  };
}

export function isSecureCookieRequest(request: Request): boolean {
  if (process.env.NODE_ENV === "production") {
    return true;
  }
  const forwardedProto = parseForwardedProto(request.headers.get("x-forwarded-proto"));
  if (forwardedProto === "https") {
    return true;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export async function setSessionCookies(
  response: NextResponse,
  session: Auth0SessionUser,
  request: Request
): Promise<void> {
  const secret = (process.env.AUTH0_SECRET ?? "").trim();
  const sealedSession = await sealEncryptedCookie(
    session,
    AUTH0_SESSION_COOKIE,
    secret
  );
  const secure = isSecureCookieRequest(request);

  response.cookies.set(AUTH0_SESSION_COOKIE, sealedSession, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  response.cookies.set(AUTH0_HINT_COOKIE, "1", {
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookies(
  response: NextResponse,
  request: Request
): void {
  const secure = isSecureCookieRequest(request);
  response.cookies.set(AUTH0_SESSION_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(AUTH0_HINT_COOKIE, "", {
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
