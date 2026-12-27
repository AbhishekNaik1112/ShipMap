import type {
  CurriculumData,
  EngineeringPrinciple,
  SearchEntry,
} from "./types";

export function buildSearchCorpus(
  data: CurriculumData,
  principles: EngineeringPrinciple[] = []
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const projectMap = new Map(data.projects.map((p) => [p.id, p]));

  for (const t of data.tracks) {
    entries.push({
      id: `track:${t.id}`,
      kind: "track",
      title: `${t.number} — ${t.title}`,
      subtitle: t.tagline,
      keywords: [t.id, t.number, ...t.core_focus, ...t.primary_stack].join(" "),
      href: `/?track=${encodeURIComponent(t.id)}`,
      docsHref: `/docs/tracks/${t.id}`,
    });
  }

  for (const p of data.projects) {
    entries.push({
      id: `project:${p.id}`,
      kind: "project",
      title: p.title,
      subtitle: `${p.track_id} · ${p.stage} · ${p.estimated_hours}h`,
      keywords: [
        p.id,
        p.track_id,
        p.stage,
        p.difficulty,
        ...p.stack,
        p.plain_english_summary,
        p.first_pass,
      ].join(" "),
      href: `/tracks/${p.track_id}/${p.id}`,
      docsHref: `/docs/projects/${p.id}`,
    });
  }

  for (const e of data.exercises) {
    const proj = projectMap.get(e.project_id);
    const trackId = proj?.track_id ?? "00-foundation";
    const laymanKeywords = (e.layman_steps ?? []).flatMap((step) => [
      step.title,
      step.explanation,
      step.analogy ?? "",
    ]);
    entries.push({
      id: `exercise:${e.id}`,
      kind: "exercise",
      title: `${e.order}. ${e.title}`,
      subtitle: `${proj?.title ?? e.project_id} · ${e.stage} · ${e.estimated_minutes}m`,
      keywords: [
        e.id,
        e.slug,
        e.stage,
        ...e.concepts,
        ...e.try_first,
        ...laymanKeywords,
        e.prompt_summary,
      ].join(" "),
      href: `/tracks/${trackId}/${e.project_id}#${e.slug}`,
      docsHref: `/docs/projects/${e.project_id}/${e.slug}`,
    });
  }

  for (const c of data.concepts) {
    const laymanKeywords = (c.layman_steps ?? []).flatMap((step) => [
      step.title,
      step.explanation,
      step.analogy ?? "",
    ]);
    entries.push({
      id: `concept:${c.id}`,
      kind: "concept",
      title: c.title,
      subtitle: c.definition,
      keywords: [c.id, ...c.tags, c.definition, ...laymanKeywords].join(" "),
      href: `/docs/concepts/${c.id}`,
      docsHref: `/docs/concepts/${c.id}`,
    });
  }

  for (const s of data.sources) {
    entries.push({
      id: `source:${s.id}`,
      kind: "source",
      title: s.title,
      subtitle: `${s.type.replace("_", " ")} · ${s.authors.join(", ")} (${s.year})`,
      keywords: [s.id, s.isbn ?? "", s.publisher ?? "", ...s.authors].join(" "),
      href: `/docs/sources#${s.id}`,
      docsHref: `/docs/sources#${s.id}`,
    });
  }

  for (const p of principles) {
    entries.push({
      id: `principle:${p.id}`,
      kind: "principle",
      title: `${p.acronym} — ${p.title}`,
      subtitle: p.one_liner,
      keywords: [
        p.id,
        p.acronym,
        p.title,
        p.category,
        p.plain_english,
        ...p.when_to_apply,
        ...p.anti_patterns,
        p.source_citation,
      ].join(" "),
      href: `/principles#${p.id}`,
      docsHref: `/principles#${p.id}`,
    });
  }

  return entries;
}
