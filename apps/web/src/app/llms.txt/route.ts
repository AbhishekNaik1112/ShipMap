import {
  getCurriculumCacheStats,
  getLiveCurriculum,
} from "@/lib/curriculum-service";
import { getLivePrinciples } from "@/lib/principles-service";
import { canonicalUrl } from "@/lib/site";

export const revalidate = 60;

export async function GET() {
  const [curriculum, principles] = await Promise.all([
    getLiveCurriculum(),
    getLivePrinciples(),
  ]);
  const stats = getCurriculumCacheStats();
  const projectsByTrack = new Map<string, typeof curriculum.projects>();
  for (const project of curriculum.projects) {
    const list = projectsByTrack.get(project.track_id) ?? [];
    list.push(project);
    projectsByTrack.set(project.track_id, list);
  }

  const lines: string[] = [
    "# ShipMap",
    "",
    "> Open-source, project-driven engineering roadmap and in-browser WASM Focus Studio for applied software and AI engineering. AI does not teach on ShipMap: learners build real systems across sequential projects and atomic exercises grounded in vetted human-authored books, RFCs, official specifications, peer-reviewed papers, and production open-source codebases.",
    "",
    `- Canonical Site: ${canonicalUrl("/")}`,
    `- Pure Docs Index (Zero-JS): ${canonicalUrl("/docs")}`,
    `- Focus Studio (COOP/COEP WASM IDE): ${canonicalUrl("/studio")}`,
    `- Daily Review (FSRS-4.5): ${canonicalUrl("/review")}`,
    `- Engineering Principles (${principles.length}): ${canonicalUrl("/principles")}`,
    `- Authoritative Human Sources (${curriculum.sources.length}): ${canonicalUrl("/docs/sources")}`,
    `- Curriculum Export (Markdown ZIP, CC BY 4.0): ${canonicalUrl("/exports/shipmap-markdown.zip")}`,
    `- Curriculum Export (Obsidian Vault ZIP, CC BY 4.0): ${canonicalUrl("/exports/shipmap-obsidian.zip")}`,
    `- Sitemap: ${canonicalUrl("/sitemap.xml")}`,
    "",
    `## Engineering Tracks (${curriculum.tracks.length} Active)`,
    "",
  ];

  for (const track of curriculum.tracks) {
    lines.push(
      `### Track ${track.number}: ${track.title} (${canonicalUrl(`/docs/tracks/${track.id}`)})`
    );
    lines.push(`- Tagline: ${track.tagline}`);
    lines.push(`- Stack: ${track.primary_stack.join(", ")}`);
    const trackProjects = projectsByTrack.get(track.id) ?? [];
    for (const proj of trackProjects) {
      lines.push(
        `- [${proj.stage.toUpperCase()}] [${proj.title}](${canonicalUrl(`/tracks/${track.id}/${proj.id}`)}): ${proj.plain_english_summary || proj.first_pass} (Pure Docs: ${canonicalUrl(`/docs/projects/${proj.id}`)}, Est: ${proj.estimated_hours}h, Tier: ${proj.runtime_tier})`
      );
    }
    lines.push("");
  }

  lines.push(`## Core Concepts (${curriculum.concepts.length})`);
  lines.push("");
  for (const concept of curriculum.concepts) {
    lines.push(
      `- [${concept.title}](${canonicalUrl(`/docs/concepts/${concept.id}`)}): ${concept.definition}`
    );
  }
  lines.push("");

  lines.push(`## Engineering Principles (${principles.length})`);
  lines.push("");
  for (const p of principles) {
    lines.push(
      `- [${p.acronym} — ${p.title}](${canonicalUrl(`/principles#${p.id}`)}): ${p.one_liner}`
    );
  }
  lines.push("");

  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
  };
  if (stats.version) {
    headers.ETag = `W/"${stats.version}"`;
  }

  return new Response(lines.join("\n"), { headers });
}
