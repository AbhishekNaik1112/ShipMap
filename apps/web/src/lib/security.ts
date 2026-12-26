export const MAX_SYNC_PAYLOAD_BYTES = 262_144; // 256 KB
export const MAX_DISCUSSION_BYTES = 4_096; // 4 KB
export const MAX_ADMIN_PAYLOAD_BYTES = 524_288; // 512 KB

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const EXERCISE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type ReadJsonResult<T = unknown> =
  | { ok: true; data: T; bytes: number }
  | { ok: false; status: 400 | 413; error: string };

export type CsrfCheckResult =
  | { ok: true; origin: string }
  | { ok: false; status: 403; error: "csrf_origin_mismatch" };

export function isValidSlug(value: string): boolean {
  return SLUG_RE.test(value);
}

export function isValidExerciseId(value: string): boolean {
  return EXERCISE_ID_RE.test(value);
}

export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function normalizeBaseUrl(raw?: string | null): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    if (url.username || url.password) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function isValidHostHeader(rawHost: string): boolean {
  const host = rawHost.trim();
  if (!host || host.length > 253) {
    return false;
  }
  if (/[\s/@?#\\]/.test(host) || host.includes("://")) {
    return false;
  }
  try {
    const url = new URL(`https://${host}`);
    if (url.username || url.password || url.pathname !== "/" || !url.hostname) {
      return false;
    }
    if (url.port) {
      const portNum = Number(url.port);
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        return false;
      }
    }
    return url.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function parseForwardedProto(
  rawProto: string | null
): "http" | "https" | null | "invalid" {
  if (rawProto === null) {
    return null;
  }
  const trimmed = rawProto.trim();
  if (!trimmed) {
    return null;
  }
  const first = trimmed.split(",")[0]?.trim().toLowerCase() ?? "";
  if (first === "http" || first === "https") {
    return first;
  }
  return "invalid";
}

export function getClientIp(request: Request): string {
  const candidates = [
    request.headers.get("cf-connecting-ip"),
    request.headers.get("x-real-ip"),
    request.headers.get("x-forwarded-for")?.split(",")[0] ?? null,
  ];
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    const trimmed = candidate.trim();
    if (trimmed && trimmed.length <= 64 && /^[0-9a-fA-F:.]+$/.test(trimmed)) {
      return trimmed;
    }
  }
  return "unknown";
}

async function readTextWithByteLimit(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; text: string; bytes: number } | { ok: false; status: 413; error: string }> {
  if (request.body && typeof request.body.getReader === "function") {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            return { ok: false, status: 413, error: "payload_too_large" };
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: false }).decode(combined);
    return { ok: true, text, bytes: totalBytes };
  }

  const text = await request.text();
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > maxBytes) {
    return { ok: false, status: 413, error: "payload_too_large" };
  }
  return { ok: true, text, bytes };
}

export async function readJsonWithSizeLimit<T = unknown>(
  request: Request,
  maxBytes: number
): Promise<ReadJsonResult<T>> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null && contentLengthHeader.trim() !== "") {
    const trimmed = contentLengthHeader.trim();
    if (!/^\d+$/.test(trimmed)) {
      return { ok: false, status: 400, error: "invalid_content_length" };
    }
    const declaredBytes = Number(trimmed);
    if (!Number.isSafeInteger(declaredBytes)) {
      return { ok: false, status: 413, error: "payload_too_large" };
    }
    if (declaredBytes > maxBytes) {
      return { ok: false, status: 413, error: "payload_too_large" };
    }
  }

  const readResult = await readTextWithByteLimit(request, maxBytes);
  if (!readResult.ok) {
    return readResult;
  }

  if (readResult.text.trim().length === 0) {
    return { ok: false, status: 400, error: "invalid_json" };
  }

  try {
    const parsed = JSON.parse(readResult.text) as T;
    return { ok: true, data: parsed, bytes: readResult.bytes };
  } catch {
    return { ok: false, status: 400, error: "invalid_json" };
  }
}

export function verifyCsrfOrigin(request: Request): CsrfCheckResult {
  const hostHeader = request.headers.get("host");
  if (hostHeader !== null && hostHeader.trim() !== "" && !isValidHostHeader(hostHeader)) {
    return { ok: false, status: 403, error: "csrf_origin_mismatch" };
  }

  const forwardedProto = parseForwardedProto(request.headers.get("x-forwarded-proto"));
  if (forwardedProto === "invalid") {
    return { ok: false, status: 403, error: "csrf_origin_mismatch" };
  }

  const expectedOrigins = new Set<string>();
  let requestUrlProto: "http" | "https" | null = null;

  try {
    const reqUrl = new URL(request.url);
    if (reqUrl.protocol === "http:" || reqUrl.protocol === "https:") {
      expectedOrigins.add(reqUrl.origin);
      requestUrlProto = reqUrl.protocol === "https:" ? "https" : "http";
    }
  } catch {
    // Ignore unparseable request.url if host header provides origin
  }

  const configuredBase = normalizeBaseUrl(process.env.AUTH0_BASE_URL);
  if (configuredBase) {
    expectedOrigins.add(configuredBase);
  } else if (hostHeader && hostHeader.trim() !== "" && isValidHostHeader(hostHeader)) {
    const proto = forwardedProto ?? requestUrlProto ?? "https";
    const hostOrigin = normalizeBaseUrl(`${proto}://${hostHeader.trim()}`);
    if (hostOrigin) {
      expectedOrigins.add(hostOrigin);
    }
  }

  if (expectedOrigins.size === 0) {
    return { ok: false, status: 403, error: "csrf_origin_mismatch" };
  }

  let candidateOrigin: string | null = null;
  const originHeader = request.headers.get("origin");
  if (originHeader !== null && originHeader.trim() !== "") {
    const trimmed = originHeader.trim();
    if (trimmed.toLowerCase() === "null") {
      return { ok: false, status: 403, error: "csrf_origin_mismatch" };
    }
    candidateOrigin = normalizeBaseUrl(trimmed);
    if (!candidateOrigin) {
      return { ok: false, status: 403, error: "csrf_origin_mismatch" };
    }
  } else {
    const refererHeader = request.headers.get("referer");
    if (refererHeader !== null && refererHeader.trim() !== "") {
      try {
        const refUrl = new URL(refererHeader.trim());
        if (refUrl.protocol === "http:" || refUrl.protocol === "https:") {
          candidateOrigin = refUrl.origin;
        }
      } catch {
        return { ok: false, status: 403, error: "csrf_origin_mismatch" };
      }
    }
  }

  if (!candidateOrigin || !expectedOrigins.has(candidateOrigin)) {
    return { ok: false, status: 403, error: "csrf_origin_mismatch" };
  }

  return { ok: true, origin: candidateOrigin };
}

function stripDangerousUriSchemes(uri: string): string {
  const decoded = uri
    .replace(/[\u0000-\u001f\u007f\s]+/g, "")
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);?/g, (_, dec: string) =>
      String.fromCharCode(Number.parseInt(dec, 10))
    )
    .toLowerCase();

  if (
    decoded.startsWith("javascript:") ||
    decoded.startsWith("vbscript:") ||
    decoded.startsWith("data:text/html")
  ) {
    return "#";
  }
  return uri;
}

function sanitizeMarkdownLinkTargets(input: string): string {
  let out = "";
  let i = 0;

  while (i < input.length) {
    const idx = input.indexOf("](", i);
    if (idx === -1) {
      out += input.slice(i);
      break;
    }

    // Skip escaped \](
    if (idx > 0 && input[idx - 1] === "\\") {
      out += input.slice(i, idx + 2);
      i = idx + 2;
      continue;
    }

    out += input.slice(i, idx + 1); // include ']'
    const openParenIdx = idx + 1;
    let j = openParenIdx + 1;
    while (j < input.length && (input[j] === " " || input[j] === "\t")) {
      j++;
    }

    let replaced = false;

    if (j < input.length && input[j] === "<") {
      let k = j + 1;
      while (k < input.length && input[k] !== ">" && input[k] !== "\n") {
        if (input[k] === "\\" && k + 1 < input.length) {
          k += 2;
          continue;
        }
        k++;
      }
      if (k < input.length && input[k] === ">") {
        const dest = input.slice(j + 1, k);
        let tail = k + 1;
        while (tail < input.length && (input[tail] === " " || input[tail] === "\t")) {
          tail++;
        }
        let titlePart = "";
        if (tail < input.length && (input[tail] === '"' || input[tail] === "'")) {
          const quote = input[tail];
          const titleStart = tail;
          tail++;
          while (tail < input.length && input[tail] !== quote && input[tail] !== "\n") {
            if (input[tail] === "\\" && tail + 1 < input.length) {
              tail += 2;
              continue;
            }
            tail++;
          }
          if (tail < input.length && input[tail] === quote) {
            tail++;
            titlePart = " " + input.slice(titleStart, tail);
            while (tail < input.length && (input[tail] === " " || input[tail] === "\t")) {
              tail++;
            }
          }
        }
        if (tail < input.length && input[tail] === ")") {
          const safe = stripDangerousUriSchemes(dest);
          if (safe !== dest) {
            out += `(${safe}${titlePart})`;
            i = tail + 1;
            replaced = true;
          }
        }
      }
    } else {
      let k = openParenIdx + 1;
      let depth = 1;
      let closeParenIdx = -1;
      while (k < input.length) {
        const ch = input[k];
        if (ch === "\\" && k + 1 < input.length) {
          k += 2;
          continue;
        }
        if (ch === "\n" && input[k + 1] === "\n") {
          break;
        }
        if (ch === "(") {
          depth++;
        } else if (ch === ")") {
          depth--;
          if (depth === 0) {
            closeParenIdx = k;
            break;
          }
        }
        k++;
      }

      if (closeParenIdx !== -1) {
        const inner = input.slice(openParenIdx + 1, closeParenIdx).trim();
        const titleMatch = inner.match(/^([\s\S]*?)(\s+(?:"[^"]*"|'[^']*'))$/);
        const dest = titleMatch ? (titleMatch[1] ?? "") : inner;
        const titlePart = titleMatch ? (titleMatch[2] ?? "") : "";
        const safe = stripDangerousUriSchemes(dest);
        if (safe !== dest) {
          out += `(${safe}${titlePart})`;
          i = closeParenIdx + 1;
          replaced = true;
        }
      }
    }

    if (!replaced) {
      out += "(";
      i = openParenIdx + 1;
    }
  }

  return out;
}

export function sanitizeMarkdownInput(input: string): string {
  let out = input;

  for (let pass = 0; pass < 5; pass++) {
    const prev = out;

    // Remove <script>, <iframe>, <object>, <embed> blocks and self-closing tags
    out = out
      .replace(/<script\b[^>]*>[\s\S]*?(?:<\/script\s*>|$)/gi, "")
      .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, "")
      .replace(/<iframe\b[^>]*\/?>/gi, "")
      .replace(/<object\b[^>]*>[\s\S]*?<\/object\s*>/gi, "")
      .replace(/<object\b[^>]*\/?>/gi, "")
      .replace(/<embed\b[^>]*>[\s\S]*?<\/embed\s*>/gi, "")
      .replace(/<embed\b[^>]*\/?>/gi, "");

    // Strip inline on*= event handlers and sanitize href/src/action/formaction inside HTML tags
    out = out.replace(
      /<([a-zA-Z][a-zA-Z0-9-]*)((?:[\s/][^>]*)?)>/g,
      (tag, tagName: string, attrs: string) => {
        if (!attrs) {
          return tag;
        }
        let cleanedAttrs = attrs;
        for (let attrPass = 0; attrPass < 10; attrPass++) {
          const prevAttrs = cleanedAttrs;
          cleanedAttrs = cleanedAttrs.replace(
            /(^|[\s/"'])on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s/>]+)/gi,
            "$1"
          );
          if (cleanedAttrs === prevAttrs) {
            break;
          }
        }
        cleanedAttrs = cleanedAttrs.replace(
          /(^|[\s/"'])((?:href|src|action|formaction|xlink:href)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s/>]+))/gi,
          (
            _m,
            boundary: string,
            prefix: string,
            dq?: string,
            sq?: string,
            bare?: string
          ) => {
            const val = dq ?? sq ?? bare ?? "";
            const safe = stripDangerousUriSchemes(val);
            if (dq !== undefined) return `${boundary}${prefix}"${safe}"`;
            if (sq !== undefined) return `${boundary}${prefix}'${safe}'`;
            return `${boundary}${prefix}${safe}`;
          }
        );
        const selfClosing = tag.endsWith("/>") ? "/>" : ">";
        return `<${tagName}${cleanedAttrs.replace(/\/+$/, "")}${selfClosing}`;
      }
    );

    // Sanitize Markdown links/images: [label](uri), [label](<uri>), and nested parens
    out = sanitizeMarkdownLinkTargets(out);

    if (out === prev) {
      break;
    }
  }

  return out;
}
