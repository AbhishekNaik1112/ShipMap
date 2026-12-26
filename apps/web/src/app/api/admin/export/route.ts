import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth0";
import {
  loadCurriculumSnapshot,
  serializeSnapshotToSql,
} from "@/lib/curriculum-db";
import {
  applyRateLimitHeaders,
  rateLimitAdmin,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const adminAuth = await requireAdminSession(request);
  if (!adminAuth.ok) {
    return NextResponse.json(
      { error: adminAuth.error },
      { status: adminAuth.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rateLimit = await rateLimitAdmin(adminAuth.user.sub);
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit);
  }

  const formatParam = (
    request.nextUrl.searchParams.get("format") ?? "json"
  ).toLowerCase();

  if (formatParam !== "json" && formatParam !== "sql") {
    return applyRateLimitHeaders(
      NextResponse.json(
        { error: "invalid_format", message: "format must be 'json' or 'sql'" },
        { status: 400 }
      ),
      rateLimit
    );
  }

  const snapshot = await loadCurriculumSnapshot();
  const dateStr = new Date().toISOString().slice(0, 10);

  if (formatParam === "sql") {
    const sqlText = serializeSnapshotToSql(snapshot);
    const response = new NextResponse(sqlText, {
      status: 200,
      headers: {
        "Content-Type": "application/sql; charset=utf-8",
        "Content-Disposition": `attachment; filename="shipmap-d1-backup-${dateStr}.sql"`,
        "Cache-Control": "no-store",
      },
    });
    return applyRateLimitHeaders(response, rateLimit);
  }

  const jsonBody = JSON.stringify(
    {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      source: snapshot.source,
      tracks: snapshot.tracks,
      projects: snapshot.projects,
      exercises: snapshot.exercises,
      concepts: snapshot.concepts,
      sources: snapshot.sources,
    },
    null,
    2
  );

  const response = new NextResponse(jsonBody, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="shipmap-d1-backup-${dateStr}.json"`,
      "Cache-Control": "no-store",
    },
  });
  return applyRateLimitHeaders(response, rateLimit);
}
