import { cache } from "react";
import {
  createCurriculumCache,
  type CurriculumCacheStats,
} from "./curriculum-cache";
import { d1Query, isD1Configured, isD1RestConfigured } from "./d1-client";
import type { EngineeringPrinciple, PrincipleCategory } from "./types";

interface DbPrincipleRow {
  id: string;
  acronym: string;
  title: string;
  category: PrincipleCategory;
  one_liner: string;
  plain_english: string;
  layman_analogy: string;
  when_to_apply_json: string;
  anti_patterns_json: string;
  bad_code: string;
  good_code: string;
  code_language: string;
  related_tracks_json: string;
  source_citation: string;
  source_url: string;
  sort_order: number;
  updated_at: string;
}

interface PrincipleWatermarkRow {
  c: number;
  max_updated_at: string | null;
}

const PRINCIPLES_WATERMARK_SQL =
  "SELECT COUNT(*) AS c, MAX(updated_at) AS max_updated_at FROM principles";

function resolveSourceKind(): "d1" | "sqlite" {
  const sqliteConfigured =
    !isD1RestConfigured() &&
    (process.env.SHIPMAP_SQLITE_PATH ?? "").trim().length > 0;
  return sqliteConfigured ? "sqlite" : "d1";
}

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

async function fetchPrinciplesFromDb(): Promise<EngineeringPrinciple[]> {
  if (!isD1Configured()) {
    throw new Error(
      "ShipMap database is not configured. Set Cloudflare D1 credentials or SHIPMAP_SQLITE_PATH."
    );
  }

  const res = await d1Query<DbPrincipleRow>(
    "SELECT id, acronym, title, category, one_liner, plain_english, layman_analogy, when_to_apply_json, anti_patterns_json, bad_code, good_code, code_language, related_tracks_json, source_citation, source_url, sort_order, updated_at FROM principles ORDER BY sort_order ASC, id ASC"
  );

  return res.results.map((row) => ({
    id: row.id,
    acronym: row.acronym,
    title: row.title,
    category: row.category,
    one_liner: row.one_liner,
    plain_english: row.plain_english,
    layman_analogy: row.layman_analogy,
    when_to_apply: parseStringArray(row.when_to_apply_json),
    anti_patterns: parseStringArray(row.anti_patterns_json),
    bad_code: row.bad_code,
    good_code: row.good_code,
    code_language: row.code_language || "typescript",
    related_tracks: parseStringArray(row.related_tracks_json),
    source_citation: row.source_citation,
    source_url: row.source_url,
    sort_order: Number(row.sort_order),
    updated_at: row.updated_at,
  }));
}

function extractPrinciplesVersion(principles: EngineeringPrinciple[]): string {
  let maxUpdated = "";
  for (const p of principles) {
    if (p.updated_at && p.updated_at > maxUpdated) {
      maxUpdated = p.updated_at;
    }
  }
  return `${resolveSourceKind()}:${principles.length}:${maxUpdated}`;
}

async function fetchPrinciplesWatermark(): Promise<string | null> {
  if (!isD1Configured()) {
    return null;
  }
  const res = await d1Query<PrincipleWatermarkRow>(PRINCIPLES_WATERMARK_SQL);
  const row = res.results[0];
  if (!row) {
    return null;
  }
  return `${resolveSourceKind()}:${Number(row.c)}:${row.max_updated_at ?? ""}`;
}

const principlesCache = createCurriculumCache<EngineeringPrinciple[]>({
  loadFull: fetchPrinciplesFromDb,
  loadVersion: fetchPrinciplesWatermark,
  extractVersion: extractPrinciplesVersion,
  freshTtlMs: 60_000,
  staleTtlMs: 300_000,
  errorBackoffMs: 10_000,
  jitterRatio: 0.1,
});

export function invalidatePrinciplesCache(): void {
  principlesCache.invalidate({ hard: true });
}

export function getPrinciplesCacheStats(): CurriculumCacheStats {
  return principlesCache.getStats();
}

export const getLivePrinciples = cache(
  async (): Promise<EngineeringPrinciple[]> => principlesCache.get()
);
