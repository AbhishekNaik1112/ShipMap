import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth0";
import {
  loadCurriculumSnapshot,
  validateCurriculumSnapshot,
  type CurriculumSnapshot,
} from "@/lib/curriculum-db";
import {
  applyRateLimitHeaders,
  rateLimitAdmin,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";
import {
  MAX_ADMIN_PAYLOAD_BYTES,
  readJsonWithSizeLimit,
  verifyCsrfOrigin,
} from "@/lib/security";

export const dynamic = "force-dynamic";

type CurriculumBody = {
  curriculum?: Partial<
    Pick<
      CurriculumSnapshot,
      "tracks" | "projects" | "exercises" | "concepts" | "sources"
    >
  >;
};

export async function POST(request: NextRequest) {
  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const adminAuth = await requireAdminSession(request);
  if (!adminAuth.ok) {
    return NextResponse.json(
      { error: adminAuth.error },
      { status: adminAuth.status }
    );
  }

  const rateLimit = await rateLimitAdmin(adminAuth.user.sub);
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit);
  }

  const contentLength = request.headers.get("content-length");
  let bodyData: CurriculumBody | null = null;

  if (contentLength === "0") {
    bodyData = {};
  } else {
    const bodyResult = await readJsonWithSizeLimit<CurriculumBody>(
      request,
      MAX_ADMIN_PAYLOAD_BYTES
    );
    if (!bodyResult.ok) {
      // Allow empty POST body when content-length was omitted
      if (bodyResult.status === 400 && bodyResult.error === "invalid_json" && !contentLength) {
        bodyData = {};
      } else {
        return applyRateLimitHeaders(
          NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status }),
          rateLimit
        );
      }
    } else {
      bodyData = bodyResult.data;
    }
  }

  if (bodyData && bodyData.curriculum !== undefined) {
    const c = bodyData.curriculum;
    if (
      !c ||
      typeof c !== "object" ||
      !Array.isArray(c.tracks) ||
      !Array.isArray(c.projects) ||
      !Array.isArray(c.exercises) ||
      !Array.isArray(c.concepts) ||
      !Array.isArray(c.sources)
    ) {
      return applyRateLimitHeaders(
        NextResponse.json(
          {
            error: "invalid_curriculum_payload",
            errors: [
              "curriculum must include tracks, projects, exercises, concepts, and sources arrays",
            ],
          },
          { status: 400 }
        ),
        rateLimit
      );
    }

    const validation = validateCurriculumSnapshot({
      tracks: c.tracks,
      projects: c.projects,
      exercises: c.exercises,
      concepts: c.concepts,
      sources: c.sources,
    });

    return applyRateLimitHeaders(
      NextResponse.json(
        {
          source: "payload",
          ...validation,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      ),
      rateLimit
    );
  }

  const snapshot = await loadCurriculumSnapshot();
  const validation = validateCurriculumSnapshot(snapshot);

  return applyRateLimitHeaders(
    NextResponse.json(
      {
        source: snapshot.source,
        ...validation,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    ),
    rateLimit
  );
}
