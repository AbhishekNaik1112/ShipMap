export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://shipmap-theta.vercel.app"
).replace(/\/+$/, "");

export function canonicalUrl(pathname: string): string {
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return normalized === "/" ? SITE_URL : `${SITE_URL}${normalized}`;
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
