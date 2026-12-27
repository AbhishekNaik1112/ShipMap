import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth0";
import { invalidateCurriculumCache } from "@/lib/curriculum-service";
import {
  loadCurriculumSnapshot,
  mapDifficultyToStage,
  validateCurriculumSnapshot,
  validateEntityDelete,
  validateEntityWrite,
  type AdminConcept,
  type AdminExercise,
  type AdminProject,
  type AdminSource,
  type AdminTrack,
  type CurriculumEntityKind,
  type CurriculumSnapshot,
  type ExerciseFileContent,
  type LaymanStep,
} from "@/lib/curriculum-db";
import { d1Execute, isD1Configured } from "@/lib/d1-client";
import {
  applyRateLimitHeaders,
  rateLimitAdmin,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";
import {
  MAX_ADMIN_PAYLOAD_BYTES,
  readJsonWithSizeLimit,
  sanitizeMarkdownInput,
  verifyCsrfOrigin,
} from "@/lib/security";

export const dynamic = "force-dynamic";

const VALID_ENTITIES = new Set<CurriculumEntityKind>([
  "track",
  "project",
  "exercise",
  "concept",
  "source",
]);

function isEntityKind(value: unknown): value is CurriculumEntityKind {
  return typeof value === "string" && VALID_ENTITIES.has(value as CurriculumEntityKind);
}

function asTrimmedString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function asFileContents(
  rawContents: unknown,
  rawPaths: unknown,
  existingContents?: ExerciseFileContent[]
): ExerciseFileContent[] {
  if (Array.isArray(rawContents)) {
    return rawContents.map((entry) => {
      const obj =
        entry && typeof entry === "object" && !Array.isArray(entry)
          ? (entry as Record<string, unknown>)
          : {};
      return {
        path: asTrimmedString(obj.path),
        content: typeof obj.content === "string" ? obj.content : "",
      };
    });
  }
  if (Array.isArray(rawPaths)) {
    const existingByPath = new Map(
      (existingContents ?? []).map((item) => [item.path, item.content])
    );
    return rawPaths.map((p) => {
      const normalized = asTrimmedString(p);
      return {
        path: normalized,
        content: existingByPath.get(normalized) ?? "",
      };
    });
  }
  return [];
}

function normalizePlannedProjects(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((entry) => {
    const obj =
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
    return {
      title: asTrimmedString(obj.title),
      summary: sanitizeMarkdownInput(asTrimmedString(obj.summary)).trim(),
      runtime_tier: asTrimmedString(obj.runtime_tier),
    };
  });
}

function normalizeReadAndInvestigate(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((entry) => {
    const obj =
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
    return {
      repo: asTrimmedString(obj.repo),
      url: asTrimmedString(obj.url),
      target_paths: asStringArray(obj.target_paths),
      focus_question: sanitizeMarkdownInput(
        asTrimmedString(obj.focus_question)
      ).trim(),
    };
  });
}

function normalizeConceptSources(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((entry) => {
    const obj =
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
    const url = asTrimmedString(obj.url);
    return {
      source_id: asTrimmedString(obj.source_id),
      section: asTrimmedString(obj.section),
      ...(url ? { url } : {}),
    };
  });
}

function normalizeLaymanStepInputs(value: unknown): LaymanStep[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const steps: LaymanStep[] = [];
  for (const entry of value) {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const title = sanitizeMarkdownInput(asTrimmedString(obj.title)).trim();
      const explanation = sanitizeMarkdownInput(
        asTrimmedString(obj.explanation)
      ).trim();
      const analogy = sanitizeMarkdownInput(asTrimmedString(obj.analogy)).trim();
      steps.push({
        title,
        explanation,
        ...(analogy.length > 0 ? { analogy } : {}),
      });
    } else if (typeof entry === "string") {
      const text = sanitizeMarkdownInput(entry).trim();
      if (text.length > 0) {
        steps.push({
          title: text.slice(0, 120),
          explanation: text,
        });
      }
    }
  }
  return steps;
}

function sanitizeAndNormalizeEntity(
  snapshot: CurriculumSnapshot,
  entity: CurriculumEntityKind,
  rawData: unknown,
  mode: "create" | "update"
): Record<string, unknown> {
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
    return {};
  }
  const raw = rawData as Record<string, unknown>;

  if (entity === "track") {
    const id = asTrimmedString(raw.id);
    const number = asTrimmedString(raw.number);
    const existing = snapshot.tracks.find((t) => t.id === id);
    const sortOrder =
      typeof raw.sort_order === "number" && Number.isFinite(raw.sort_order)
        ? Math.trunc(raw.sort_order)
        : existing?.sort_order ?? (Number.parseInt(number, 10) || 0);

    return {
      id,
      number,
      title: asTrimmedString(raw.title),
      tagline: sanitizeMarkdownInput(asTrimmedString(raw.tagline)).trim(),
      status: asTrimmedString(raw.status, "active"),
      core_focus: asStringArray(raw.core_focus),
      primary_stack: asStringArray(raw.primary_stack),
      builds_on_tracks: asStringArray(raw.builds_on_tracks),
      projects: Array.isArray(raw.projects)
        ? asStringArray(raw.projects)
        : existing?.projects ?? [],
      planned_projects: normalizePlannedProjects(raw.planned_projects),
      license: asTrimmedString(raw.license, "CC-BY-4.0") || "CC-BY-4.0",
      sort_order: sortOrder,
    };
  }

  if (entity === "project") {
    const id = asTrimmedString(raw.id);
    const trackId = asTrimmedString(raw.track_id);
    const difficulty = asTrimmedString(
      raw.difficulty,
      "intermediate"
    ) as AdminProject["difficulty"];
    const existing = snapshot.projects.find((p) => p.id === id);
    const sortOrder =
      typeof raw.sort_order === "number" && Number.isFinite(raw.sort_order)
        ? Math.trunc(raw.sort_order)
        : existing?.sort_order ??
          snapshot.projects.filter((p) => p.track_id === trackId).length;

    return {
      id,
      track_id: trackId,
      title: asTrimmedString(raw.title),
      difficulty,
      stage: mapDifficultyToStage(
        difficulty,
        typeof raw.stage === "string" ? raw.stage.trim() : undefined
      ),
      estimated_hours:
        typeof raw.estimated_hours === "number"
          ? raw.estimated_hours
          : Number(raw.estimated_hours),
      runtime_tier: asTrimmedString(raw.runtime_tier, "wasm"),
      stack: asStringArray(raw.stack),
      builds_on: asStringArray(raw.builds_on),
      first_pass: sanitizeMarkdownInput(asTrimmedString(raw.first_pass)).trim(),
      final_capstone: sanitizeMarkdownInput(
        asTrimmedString(raw.final_capstone)
      ).trim(),
      read_and_investigate: normalizeReadAndInvestigate(raw.read_and_investigate),
      exercises: Array.isArray(raw.exercises)
        ? asStringArray(raw.exercises)
        : existing?.exercises ?? [],
      overview_md: sanitizeMarkdownInput(
        typeof raw.overview_md === "string" ? raw.overview_md : ""
      ),
      plain_english_summary: sanitizeMarkdownInput(
        asTrimmedString(raw.plain_english_summary)
      ).trim(),
      license: asTrimmedString(raw.license, "CC-BY-4.0") || "CC-BY-4.0",
      sort_order: sortOrder,
    };
  }

  if (entity === "exercise") {
    const id = asTrimmedString(raw.id);
    const existing =
      mode === "update" ? snapshot.exercises.find((e) => e.id === id) : undefined;
    const starterContents = asFileContents(
      raw.starter_file_contents,
      raw.starter_files,
      existing?.starter_file_contents
    );
    const testContents = asFileContents(
      raw.test_file_contents,
      raw.test_files,
      existing?.test_file_contents
    );
    const projectId = asTrimmedString(raw.project_id);
    const parentProj = snapshot.projects.find((p) => p.id === projectId);
    const stageRaw = typeof raw.stage === "string" ? raw.stage.trim() : undefined;
    const stage =
      stageRaw === "beginner" ||
      stageRaw === "intermediate" ||
      stageRaw === "advanced"
        ? stageRaw
        : parentProj?.stage ?? "intermediate";

    const rawSpec =
      raw.verification_spec &&
      typeof raw.verification_spec === "object" &&
      !Array.isArray(raw.verification_spec)
        ? (raw.verification_spec as Record<string, unknown>)
        : {};

    return {
      id,
      project_id: projectId,
      slug: asTrimmedString(raw.slug),
      title: asTrimmedString(raw.title),
      order: typeof raw.order === "number" ? raw.order : Number(raw.order),
      stage,
      estimated_minutes:
        typeof raw.estimated_minutes === "number"
          ? raw.estimated_minutes
          : Number(raw.estimated_minutes),
      runtime_tier: asTrimmedString(raw.runtime_tier, "wasm"),
      concepts: asStringArray(raw.concepts),
      try_first: asStringArray(raw.try_first),
      scope_guardrails: asStringArray(raw.scope_guardrails),
      verification_spec: {
        mode: asTrimmedString(rawSpec.mode),
        command: asTrimmedString(rawSpec.command),
        rubric: asStringArray(rawSpec.rubric),
      },
      starter_files: starterContents.map((f) => f.path),
      test_files: testContents.map((f) => f.path),
      starter_file_contents: starterContents,
      test_file_contents: testContents,
      prompt_md: sanitizeMarkdownInput(
        typeof raw.prompt_md === "string" ? raw.prompt_md : ""
      ),
      layman_steps: normalizeLaymanStepInputs(raw.layman_steps),
      license: asTrimmedString(raw.license, "CC-BY-4.0") || "CC-BY-4.0",
    };
  }

  if (entity === "concept") {
    return {
      id: asTrimmedString(raw.id),
      title: asTrimmedString(raw.title),
      definition: sanitizeMarkdownInput(asTrimmedString(raw.definition)).trim(),
      layman_steps: normalizeLaymanStepInputs(raw.layman_steps),
      tags: asStringArray(raw.tags),
      sources: normalizeConceptSources(raw.sources),
      quiz: Array.isArray(raw.quiz)
        ? raw.quiz.map((q) => {
            const item =
              q && typeof q === "object" && !Array.isArray(q)
                ? (q as Record<string, unknown>)
                : {};
            return {
              id: asTrimmedString(item.id),
              question: sanitizeMarkdownInput(
                asTrimmedString(item.question)
              ).trim(),
              expected_answer: sanitizeMarkdownInput(
                asTrimmedString(item.expected_answer)
              ).trim(),
              explanation: sanitizeMarkdownInput(
                asTrimmedString(item.explanation)
              ).trim(),
              common_misconception: sanitizeMarkdownInput(
                asTrimmedString(item.common_misconception)
              ).trim(),
            };
          })
        : [],
      license: asTrimmedString(raw.license, "CC-BY-4.0") || "CC-BY-4.0",
    };
  }

  // source
  const isbn = asTrimmedString(raw.isbn);
  const publisher = asTrimmedString(raw.publisher);
  return {
    id: asTrimmedString(raw.id),
    type: asTrimmedString(raw.type, "book"),
    title: asTrimmedString(raw.title),
    authors: asStringArray(raw.authors),
    year: typeof raw.year === "number" ? raw.year : Number(raw.year),
    ...(isbn ? { isbn } : {}),
    ...(publisher ? { publisher } : {}),
    url: asTrimmedString(raw.url),
  };
}

async function persistEntityToD1(
  entity: CurriculumEntityKind,
  data: Record<string, unknown>,
  mode: "create" | "update",
  nowIso: string
): Promise<void> {
  if (entity === "track") {
    const t = data as unknown as AdminTrack;
    const sortOrder = t.sort_order ?? (Number.parseInt(t.number, 10) || 0);
    if (mode === "create") {
      await d1Execute(
        `INSERT INTO tracks (
           id, number, title, tagline, status, core_focus_json, primary_stack_json,
           builds_on_tracks_json, planned_projects_json, license, sort_order, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.number,
          t.title,
          t.tagline,
          t.status,
          JSON.stringify(t.core_focus),
          JSON.stringify(t.primary_stack),
          JSON.stringify(t.builds_on_tracks),
          JSON.stringify(t.planned_projects),
          t.license,
          sortOrder,
          nowIso,
        ]
      );
    } else {
      await d1Execute(
        `UPDATE tracks SET
           number = ?, title = ?, tagline = ?, status = ?, core_focus_json = ?,
           primary_stack_json = ?, builds_on_tracks_json = ?, planned_projects_json = ?,
           license = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`,
        [
          t.number,
          t.title,
          t.tagline,
          t.status,
          JSON.stringify(t.core_focus),
          JSON.stringify(t.primary_stack),
          JSON.stringify(t.builds_on_tracks),
          JSON.stringify(t.planned_projects),
          t.license,
          sortOrder,
          nowIso,
          t.id,
        ]
      );
    }
    return;
  }

  if (entity === "project") {
    const p = data as unknown as AdminProject;
    const sortOrder = p.sort_order ?? 0;
    if (mode === "create") {
      await d1Execute(
        `INSERT INTO projects (
           id, track_id, title, difficulty, stage, estimated_hours, runtime_tier,
           stack_json, builds_on_json, first_pass, final_capstone,
           read_and_investigate_json, overview_md, plain_english_summary,
           license, sort_order, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.track_id,
          p.title,
          p.difficulty,
          p.stage,
          p.estimated_hours,
          p.runtime_tier,
          JSON.stringify(p.stack),
          JSON.stringify(p.builds_on),
          p.first_pass,
          p.final_capstone,
          JSON.stringify(p.read_and_investigate),
          p.overview_md,
          p.plain_english_summary ?? "",
          p.license,
          sortOrder,
          nowIso,
        ]
      );
    } else {
      await d1Execute(
        `UPDATE projects SET
           track_id = ?, title = ?, difficulty = ?, stage = ?, estimated_hours = ?,
           runtime_tier = ?, stack_json = ?, builds_on_json = ?, first_pass = ?,
           final_capstone = ?, read_and_investigate_json = ?, overview_md = ?,
           plain_english_summary = ?, license = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`,
        [
          p.track_id,
          p.title,
          p.difficulty,
          p.stage,
          p.estimated_hours,
          p.runtime_tier,
          JSON.stringify(p.stack),
          JSON.stringify(p.builds_on),
          p.first_pass,
          p.final_capstone,
          JSON.stringify(p.read_and_investigate),
          p.overview_md,
          p.plain_english_summary ?? "",
          p.license,
          sortOrder,
          nowIso,
          p.id,
        ]
      );
    }
    return;
  }

  if (entity === "exercise") {
    const e = data as unknown as AdminExercise;
    if (mode === "create") {
      await d1Execute(
        `INSERT INTO exercises (
           id, project_id, slug, title, order_num, stage, estimated_minutes,
           runtime_tier, concepts_json, try_first_json, scope_guardrails_json,
           verification_spec_json, starter_files_json, test_files_json,
           prompt_md, layman_steps_json, license, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          e.id,
          e.project_id,
          e.slug,
          e.title,
          e.order,
          e.stage,
          e.estimated_minutes,
          e.runtime_tier,
          JSON.stringify(e.concepts),
          JSON.stringify(e.try_first),
          JSON.stringify(e.scope_guardrails),
          JSON.stringify(e.verification_spec),
          JSON.stringify(e.starter_file_contents),
          JSON.stringify(e.test_file_contents),
          e.prompt_md,
          JSON.stringify(e.layman_steps ?? []),
          e.license,
          nowIso,
        ]
      );
    } else {
      await d1Execute(
        `UPDATE exercises SET
           project_id = ?, slug = ?, title = ?, order_num = ?, stage = ?,
           estimated_minutes = ?, runtime_tier = ?, concepts_json = ?,
           try_first_json = ?, scope_guardrails_json = ?, verification_spec_json = ?,
           starter_files_json = ?, test_files_json = ?, prompt_md = ?,
           layman_steps_json = ?, license = ?, updated_at = ?
         WHERE id = ?`,
        [
          e.project_id,
          e.slug,
          e.title,
          e.order,
          e.stage,
          e.estimated_minutes,
          e.runtime_tier,
          JSON.stringify(e.concepts),
          JSON.stringify(e.try_first),
          JSON.stringify(e.scope_guardrails),
          JSON.stringify(e.verification_spec),
          JSON.stringify(e.starter_file_contents),
          JSON.stringify(e.test_file_contents),
          e.prompt_md,
          JSON.stringify(e.layman_steps ?? []),
          e.license,
          nowIso,
          e.id,
        ]
      );
    }
    return;
  }

  if (entity === "concept") {
    const c = data as unknown as AdminConcept;
    if (mode === "create") {
      await d1Execute(
        `INSERT INTO concepts (
           id, title, definition, layman_steps_json, tags_json,
           sources_json, quiz_json, license, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.id,
          c.title,
          c.definition,
          JSON.stringify(c.layman_steps ?? []),
          JSON.stringify(c.tags),
          JSON.stringify(c.sources),
          JSON.stringify(c.quiz),
          c.license,
          nowIso,
        ]
      );
    } else {
      await d1Execute(
        `UPDATE concepts SET
           title = ?, definition = ?, layman_steps_json = ?, tags_json = ?,
           sources_json = ?, quiz_json = ?, license = ?, updated_at = ?
         WHERE id = ?`,
        [
          c.title,
          c.definition,
          JSON.stringify(c.layman_steps ?? []),
          JSON.stringify(c.tags),
          JSON.stringify(c.sources),
          JSON.stringify(c.quiz),
          c.license,
          nowIso,
          c.id,
        ]
      );
    }
    return;
  }

  // source
  const s = data as unknown as AdminSource;
  if (mode === "create") {
    await d1Execute(
      `INSERT INTO sources (
         id, type, title, authors_json, year, isbn, publisher, url, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        s.id,
        s.type,
        s.title,
        JSON.stringify(s.authors),
        s.year,
        s.isbn ?? null,
        s.publisher ?? null,
        s.url,
        nowIso,
      ]
    );
  } else {
    await d1Execute(
      `UPDATE sources SET
         type = ?, title = ?, authors_json = ?, year = ?, isbn = ?,
         publisher = ?, url = ?, updated_at = ?
       WHERE id = ?`,
      [
        s.type,
        s.title,
        JSON.stringify(s.authors),
        s.year,
        s.isbn ?? null,
        s.publisher ?? null,
        s.url,
        nowIso,
        s.id,
      ]
    );
  }
}

async function deleteEntityFromD1(
  entity: CurriculumEntityKind,
  id: string
): Promise<void> {
  switch (entity) {
    case "track":
      await d1Execute("DELETE FROM tracks WHERE id = ?", [id]);
      return;
    case "project":
      await d1Execute("DELETE FROM projects WHERE id = ?", [id]);
      return;
    case "exercise":
      await d1Execute("DELETE FROM exercises WHERE id = ?", [id]);
      return;
    case "concept":
      await d1Execute("DELETE FROM concepts WHERE id = ?", [id]);
      return;
    case "source":
      await d1Execute("DELETE FROM sources WHERE id = ?", [id]);
      return;
  }
}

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

  if (!isD1Configured()) {
    return applyRateLimitHeaders(
      NextResponse.json(
        { error: "d1_unconfigured", message: "Cloudflare D1 is not configured; CMS is unavailable." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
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
        tracks: snapshot.tracks,
        projects: snapshot.projects,
        exercises: snapshot.exercises,
        concepts: snapshot.concepts,
        sources: snapshot.sources,
        validation,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    ),
    rateLimit
  );
}

async function handleUpsert(
  request: NextRequest,
  mode: "create" | "update"
) {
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

  const bodyResult = await readJsonWithSizeLimit<{
    entity?: unknown;
    data?: unknown;
  }>(request, MAX_ADMIN_PAYLOAD_BYTES);

  if (!bodyResult.ok) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status }),
      rateLimit
    );
  }

  if (!isD1Configured()) {
    return applyRateLimitHeaders(
      NextResponse.json(
        { error: "d1_unconfigured", message: "Cloudflare D1 is not configured; CMS is read-only." },
        { status: 503 }
      ),
      rateLimit
    );
  }

  if (
    !bodyResult.data ||
    typeof bodyResult.data !== "object" ||
    Array.isArray(bodyResult.data)
  ) {
    return applyRateLimitHeaders(
      NextResponse.json(
        { error: "invalid_payload", errors: ["Request body must be a JSON object"] },
        { status: 400 }
      ),
      rateLimit
    );
  }

  const { entity, data } = bodyResult.data;
  if (!isEntityKind(entity)) {
    return applyRateLimitHeaders(
      NextResponse.json(
        { error: "invalid_entity", errors: ["entity must be track, project, exercise, concept, or source"] },
        { status: 400 }
      ),
      rateLimit
    );
  }

  const snapshot = await loadCurriculumSnapshot();
  const normalized = sanitizeAndNormalizeEntity(snapshot, entity, data, mode);
  const check = validateEntityWrite(snapshot, entity, normalized, mode);
  if (!check.ok) {
    return applyRateLimitHeaders(
      NextResponse.json(
        {
          error: check.status === 409 ? "conflict" : check.status === 404 ? "not_found" : "validation_failed",
          errors: check.errors,
        },
        { status: check.status }
      ),
      rateLimit
    );
  }

  const nowIso = new Date().toISOString();
  await persistEntityToD1(entity, normalized, mode, nowIso);
  invalidateCurriculumCache();
  revalidatePath("/", "layout");

  const updated = await loadCurriculumSnapshot();
  const validation = validateCurriculumSnapshot(updated);
  const entityId = String(normalized.id ?? "");

  return applyRateLimitHeaders(
    NextResponse.json(
      {
        ok: true,
        entity,
        id: entityId,
        source: updated.source,
        tracks: updated.tracks,
        projects: updated.projects,
        exercises: updated.exercises,
        concepts: updated.concepts,
        sources: updated.sources,
        validation,
      },
      { status: mode === "create" ? 201 : 200, headers: { "Cache-Control": "no-store" } }
    ),
    rateLimit
  );
}

export async function POST(request: NextRequest) {
  return handleUpsert(request, "create");
}

export async function PUT(request: NextRequest) {
  return handleUpsert(request, "update");
}

export async function DELETE(request: NextRequest) {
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

  let entityParam: unknown = request.nextUrl.searchParams.get("entity");
  let idParam: unknown = request.nextUrl.searchParams.get("id");

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null && contentLengthHeader.trim() !== "") {
    if (!/^\d+$/.test(contentLengthHeader.trim())) {
      return applyRateLimitHeaders(
        NextResponse.json({ error: "invalid_content_length" }, { status: 400 }),
        rateLimit
      );
    }
    if (Number(contentLengthHeader.trim()) > MAX_ADMIN_PAYLOAD_BYTES) {
      return applyRateLimitHeaders(
        NextResponse.json({ error: "payload_too_large" }, { status: 413 }),
        rateLimit
      );
    }
  }

  if (!entityParam || !idParam) {
    const bodyResult = await readJsonWithSizeLimit<{
      entity?: unknown;
      id?: unknown;
    }>(request, MAX_ADMIN_PAYLOAD_BYTES);
    if (!bodyResult.ok) {
      return applyRateLimitHeaders(
        NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status }),
        rateLimit
      );
    }
    if (
      !bodyResult.data ||
      typeof bodyResult.data !== "object" ||
      Array.isArray(bodyResult.data)
    ) {
      return applyRateLimitHeaders(
        NextResponse.json(
          { error: "invalid_payload", errors: ["Request body must be a JSON object"] },
          { status: 400 }
        ),
        rateLimit
      );
    }
    entityParam = bodyResult.data.entity;
    idParam = bodyResult.data.id;
  }

  if (!isD1Configured()) {
    return applyRateLimitHeaders(
      NextResponse.json(
        { error: "d1_unconfigured", message: "Cloudflare D1 is not configured; CMS is read-only." },
        { status: 503 }
      ),
      rateLimit
    );
  }

  if (!isEntityKind(entityParam) || typeof idParam !== "string" || !idParam.trim()) {
    return applyRateLimitHeaders(
      NextResponse.json(
        {
          error: "invalid_delete_params",
          errors: ["Both valid entity and non-empty id are required"],
        },
        { status: 400 }
      ),
      rateLimit
    );
  }

  const id = idParam.trim();
  const snapshot = await loadCurriculumSnapshot();
  const delCheck = validateEntityDelete(snapshot, entityParam, id);
  if (!delCheck.ok) {
    return applyRateLimitHeaders(
      NextResponse.json(
        {
          error: delCheck.status === 404 ? "not_found" : "referential_integrity_conflict",
          errors: delCheck.errors,
        },
        { status: delCheck.status }
      ),
      rateLimit
    );
  }

  await deleteEntityFromD1(entityParam, id);
  invalidateCurriculumCache();
  revalidatePath("/", "layout");

  const updated = await loadCurriculumSnapshot();
  const validation = validateCurriculumSnapshot(updated);

  return applyRateLimitHeaders(
    NextResponse.json(
      {
        ok: true,
        entity: entityParam,
        id,
        source: updated.source,
        tracks: updated.tracks,
        projects: updated.projects,
        exercises: updated.exercises,
        concepts: updated.concepts,
        sources: updated.sources,
        validation,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    ),
    rateLimit
  );
}
