import { NextResponse } from "next/server";
import {
  getCurriculumCacheStats,
  getLiveCurriculumSnapshot,
} from "@/lib/curriculum-service";
import {
  getLivePrinciples,
  getPrinciplesCacheStats,
} from "@/lib/principles-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [snapshot, principles] = await Promise.all([
      getLiveCurriculumSnapshot(),
      getLivePrinciples(),
    ]);
    const cache = getCurriculumCacheStats();
    const principlesCache = getPrinciplesCacheStats();
    return NextResponse.json(
      {
        ok: true,
        source: snapshot.source,
        counts: {
          tracks: snapshot.tracks.length,
          projects: snapshot.projects.length,
          exercises: snapshot.exercises.length,
          concepts: snapshot.concepts.length,
          sources: snapshot.sources.length,
          principles: principles.length,
        },
        cache,
        principlesCache,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "curriculum_db_unavailable",
        message: err instanceof Error ? err.message : "Database unavailable",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
