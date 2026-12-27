import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocsShell } from "@/components/DocsShell";
import {
  formatRuntimeTier,
  getLiveConceptById,
  getLiveCurriculum,
  getLiveExercisesForProject,
  getLiveProjectById,
  getLiveTrackById,
} from "@/lib/curriculum-service";
import { canonicalUrl, serializeJsonLd } from "@/lib/site";

export const revalidate = 60;
export const dynamicParams = true;

interface DocsPageProps {
  params: Promise<{
    slug?: string[];
  }>;
}

export async function generateStaticParams(): Promise<Array<{ slug?: string[] }>> {
  const curriculum = await getLiveCurriculum();
  const params: Array<{ slug?: string[] }> = [
    { slug: undefined },
    { slug: ["sources"] },
  ];

  for (const track of curriculum.tracks) {
    params.push({ slug: ["tracks", track.id] });
  }

  for (const project of curriculum.projects) {
    params.push({ slug: ["projects", project.id] });
    for (const exSlug of project.exercises) {
      params.push({ slug: ["projects", project.id, exSlug] });
    }
  }

  for (const concept of curriculum.concepts) {
    params.push({ slug: ["concepts", concept.id] });
  }

  return params;
}

export async function generateMetadata({
  params,
}: DocsPageProps): Promise<Metadata> {
  const { slug = [] } = await params;

  if (slug.length === 0) {
    return {
      title: "Pure Docs Index",
      description:
        "Zero-JavaScript, print-ready ShipMap curriculum documentation across all 10 tracks.",
      alternates: { canonical: canonicalUrl("/docs") },
    };
  }

  if (slug[0] === "sources" && slug.length === 1) {
    return {
      title: "Authoritative Human Sources & ISBNs",
      description:
        "Curated books, RFCs, peer-reviewed papers, official specifications, and real open-source repositories referenced in ShipMap.",
      alternates: { canonical: canonicalUrl("/docs/sources") },
    };
  }

  if (slug[0] === "tracks" && slug[1]) {
    const track = await getLiveTrackById(slug[1]);
    if (track) {
      return {
        title: `Track ${track.number}: ${track.title} — Docs`,
        description: track.tagline,
        alternates: { canonical: canonicalUrl(`/docs/tracks/${track.id}`) },
      };
    }
  }

  if (slug[0] === "projects" && slug[1]) {
    const project = await getLiveProjectById(slug[1]);
    if (project) {
      if (slug[2]) {
        const ex = (await getLiveExercisesForProject(project.id)).find(
          (e) => e.slug === slug[2]
        );
        if (ex) {
          return {
            title: `${ex.order}. ${ex.title} — Docs`,
            description: ex.prompt_summary,
            alternates: {
              canonical: canonicalUrl(`/docs/projects/${project.id}/${ex.slug}`),
            },
          };
        }
      }
      return {
        title: `${project.title} — Docs`,
        description: project.first_pass,
        alternates: { canonical: canonicalUrl(`/docs/projects/${project.id}`) },
      };
    }
  }

  if (slug[0] === "concepts" && slug[1]) {
    const concept = await getLiveConceptById(slug[1]);
    if (concept) {
      return {
        title: `${concept.title} — Concept Docs`,
        description: concept.definition,
        alternates: { canonical: canonicalUrl(`/docs/concepts/${concept.id}`) },
      };
    }
  }

  return { title: "Pure Docs" };
}

export default async function DocsPage({ params }: DocsPageProps) {
  const { slug = [] } = await params;
  const curriculum = await getLiveCurriculum();
  const sourcesById = new Map(curriculum.sources.map((s) => [s.id, s]));
  const conceptsById = new Map(curriculum.concepts.map((c) => [c.id, c]));
  const projectsById = new Map(curriculum.projects.map((p) => [p.id, p]));
  const tracksById = new Map(curriculum.tracks.map((t) => [t.id, t]));

  // 1. /docs (Index)
  if (slug.length === 0) {
    return (
      <DocsShell curriculum={curriculum} currentPath="/docs" breadcrumbs={[]}>
        <h1>ShipMap Pure Docs</h1>
        <p>
          <strong>AI does not teach on ShipMap.</strong> This reading mode works
          with JavaScript completely disabled and formats cleanly for print.
        </p>

        <div className="my-4 flex flex-wrap gap-2">
          <a
            href="/exports/shipmap-markdown.zip"
            download="shipmap-markdown.zip"
            className="inline-block rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-border-strong"
          >
            Download Markdown ZIP
          </a>
          <a
            href="/exports/shipmap-obsidian.zip"
            download="shipmap-obsidian.zip"
            className="inline-block rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-border-strong"
          >
            Download Obsidian Vault ZIP
          </a>
        </div>

        <h2>Tracks (00–09)</h2>
        <div className="w-full overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th>Track</th>
                <th>Status</th>
                <th>Focus</th>
              </tr>
            </thead>
            <tbody>
              {curriculum.tracks.map((t) => (
                <tr key={t.id}>
                  <td>
                    <a href={`/docs/tracks/${t.id}`}>
                      <span className="font-mono tabular-nums">{t.number}</span> —{" "}
                      {t.title}
                    </a>
                  </td>
                  <td>
                    <code>{t.status}</code>
                  </td>
                  <td>{t.tagline}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>Active Projects</h2>
        <ul>
          {curriculum.projects.map((p) => (
            <li key={p.id}>
              <a href={`/docs/projects/${p.id}`}>{p.title}</a> (
              <span className="tabular-nums">{p.estimated_hours}h</span>,{" "}
              {p.exercises.length} exercises,{" "}
              <code>{formatRuntimeTier(p.runtime_tier)}</code>)
            </li>
          ))}
        </ul>

        <h2>Concepts &amp; Diagnostic Quizzes</h2>
        <ul>
          {curriculum.concepts.map((c) => (
            <li key={c.id}>
              <a href={`/docs/concepts/${c.id}`}>{c.title}</a>
            </li>
          ))}
        </ul>
      </DocsShell>
    );
  }

  // 2. /docs/sources
  if (slug.length === 1 && slug[0] === "sources") {
    return (
      <DocsShell
        curriculum={curriculum}
        currentPath="/docs/sources"
        breadcrumbs={[{ label: "Sources" }]}
      >
        <h1>Authoritative Human Sources &amp; Bibliography</h1>
        <p>
          ShipMap cites real books (with verified ISBNs), RFCs, official
          specifications, peer-reviewed papers, and production open-source
          codebases. Zero copyrighted textbooks are hosted here.
        </p>

        <div className="space-y-4">
          {curriculum.sources.map((src) => (
            <section
              key={src.id}
              id={src.id}
              className="rounded-[8px] border border-hairline bg-surface p-4"
            >
              <h2 className="!mt-0 !border-b-0 !pb-0 text-base">
                {src.title}
              </h2>
              <p className="!mb-1 font-mono text-xs text-ink-muted">
                <code>{src.id}</code> · {src.type} ·{" "}
                <span className="tabular-nums">{src.year}</span>
                {src.publisher ? ` · ${src.publisher}` : ""}
                {src.isbn ? ` · ISBN ${src.isbn}` : ""}
              </p>
              <p className="!mb-1 text-xs">
                <strong>Authors:</strong> {src.authors.join(", ")}
              </p>
              <p className="!mb-0 text-xs">
                <strong>URL:</strong>{" "}
                <a href={src.url} target="_blank" rel="noopener noreferrer">
                  {src.url}
                </a>
              </p>
            </section>
          ))}
        </div>
      </DocsShell>
    );
  }

  // 3. /docs/tracks/[trackId]
  if (slug.length === 2 && slug[0] === "tracks") {
    const track = await getLiveTrackById(slug[1]!);
    if (!track) notFound();

    return (
      <DocsShell
        curriculum={curriculum}
        currentPath={`/docs/tracks/${track.id}`}
        breadcrumbs={[{ label: `Track ${track.number}` }]}
      >
        <h1>
          Track {track.number}: {track.title}
        </h1>
        <p>{track.tagline}</p>

        <ul>
          <li>
            <strong>Status:</strong> <code>{track.status}</code>
          </li>
          <li>
            <strong>Primary Stack:</strong> {track.primary_stack.join(", ")}
          </li>
          <li>
            <strong>Builds On Tracks:</strong>{" "}
            {track.builds_on_tracks.length === 0
              ? "None (entry track)"
              : track.builds_on_tracks.map((depId, idx) => {
                  const dep = tracksById.get(depId);
                  return (
                    <span key={depId}>
                      {idx > 0 ? ", " : ""}
                      <a href={`/docs/tracks/${depId}`}>
                        {dep ? `${dep.number} — ${dep.title}` : depId}
                      </a>
                    </span>
                  );
                })}
          </li>
        </ul>

        <h2>Core Engineering Focus</h2>
        <ul>
          {track.core_focus.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        {track.status === "active" ? (
          <>
            <h2>Active Projects by Stage</h2>
            {(
              [
                { key: "first_principles", heading: "Stage 0: First Principles" },
                { key: "beginner", heading: "Stage 1: Beginner" },
                { key: "intermediate", heading: "Stage 2: Intermediate" },
                { key: "advanced", heading: "Stage 3: Advanced" },
              ] as const
            ).map(({ key, heading }) => {
              const stageProjects = track.projects
                .map((pid) => projectsById.get(pid))
                .filter((proj): proj is NonNullable<typeof proj> => Boolean(proj))
                .filter((proj) => proj.stage === key);
              if (stageProjects.length === 0) return null;
              return (
                <section key={key} aria-label={heading}>
                  <h3>{heading}</h3>
                  <ul>
                    {stageProjects.map((proj) => (
                      <li key={proj.id}>
                        <a href={`/docs/projects/${proj.id}`}>{proj.title}</a> (
                        <span className="tabular-nums">
                          {proj.estimated_hours}h
                        </span>
                        , {proj.difficulty},{" "}
                        <code>{formatRuntimeTier(proj.runtime_tier)}</code>) —{" "}
                        <a href={`/tracks/${proj.track_id}/${proj.id}`}>
                          Interactive Overview
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </>
        ) : (
          <>
            <h2>Planned Projects (Metadata)</h2>
            <ul>
              {track.planned_projects.map((pp) => (
                <li key={pp.title}>
                  <strong>{pp.title}</strong> (<code>{pp.runtime_tier}</code>):{" "}
                  {pp.summary}
                </li>
              ))}
            </ul>
          </>
        )}
      </DocsShell>
    );
  }

  // 4. /docs/projects/[projectId]
  if (slug.length === 2 && slug[0] === "projects") {
    const project = await getLiveProjectById(slug[1]!);
    if (!project) notFound();
    const track = tracksById.get(project.track_id);
    const exercises = await getLiveExercisesForProject(project.id);

    const projectDocUrl = canonicalUrl(`/docs/projects/${project.id}`);
    const projectJsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "LearningResource",
          name: project.title,
          description: project.first_pass,
          url: projectDocUrl,
          educationalLevel: project.difficulty,
          timeRequired: `PT${project.estimated_hours}H`,
          license: "https://creativecommons.org/licenses/by/4.0/",
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Pure Docs", item: canonicalUrl("/docs") },
            {
              "@type": "ListItem",
              position: 2,
              name: track ? `Track ${track.number}` : project.track_id,
              item: canonicalUrl(`/docs/tracks/${project.track_id}`),
            },
            { "@type": "ListItem", position: 3, name: project.title, item: projectDocUrl },
          ],
        },
      ],
    };

    return (
      <DocsShell
        curriculum={curriculum}
        currentPath={`/docs/projects/${project.id}`}
        breadcrumbs={[
          {
            label: track ? `Track ${track.number}` : project.track_id,
            href: `/docs/tracks/${project.track_id}`,
          },
          { label: project.title },
        ]}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(projectJsonLd) }}
        />
        <h1>{project.title}</h1>
        <p className="font-mono text-xs text-ink-muted">
          Track:{" "}
          <a href={`/docs/tracks/${project.track_id}`}>
            {track ? `${track.number} — ${track.title}` : project.track_id}
          </a>{" "}
          · Stage: <code>{project.stage}</code> · Difficulty:{" "}
          <code>{project.difficulty}</code> · Est.:{" "}
          <span className="tabular-nums">{project.estimated_hours}h</span> ·
          Tier: <code>{project.runtime_tier}</code>
        </p>

        {project.builds_on.length > 0 && (
          <p>
            <strong>Builds On:</strong>{" "}
            {project.builds_on.map((depId, idx) => {
              const dep = projectsById.get(depId);
              return (
                <span key={depId}>
                  {idx > 0 ? ", " : ""}
                  <a href={`/docs/projects/${depId}`}>
                    {dep?.title ?? depId}
                  </a>
                </span>
              );
            })}
          </p>
        )}

        {project.plain_english_summary && (
          <section aria-label="In Plain English">
            <h2>In Plain English</h2>
            <p>{project.plain_english_summary}</p>
          </section>
        )}

        <div dangerouslySetInnerHTML={{ __html: project.overview_html }} />

        <h2>First Pass</h2>
        <p>{project.first_pass}</p>

        <h2>Exercise Sequence</h2>
        <ol>
          {exercises.map((ex) => (
            <li key={ex.id}>
              <a href={`/docs/projects/${project.id}/${ex.slug}`}>
                {ex.title}
              </a>{" "}
              (<span className="tabular-nums">{ex.estimated_minutes} min</span>)
            </li>
          ))}
        </ol>

        <h2>Final Capstone</h2>
        <p>{project.final_capstone}</p>

        <h2>Read &amp; Investigate</h2>
        <ul>
          {project.read_and_investigate.map((ri) => (
            <li key={ri.repo}>
              <a href={ri.url} target="_blank" rel="noopener noreferrer">
                <strong>{ri.repo}</strong>
              </a>{" "}
              — Paths:{" "}
              {ri.target_paths.map((tp, idx) => (
                <span key={tp}>
                  {idx > 0 ? ", " : ""}
                  <code>{tp}</code>
                </span>
              ))}
              <br />
              <span>Focus Question: {ri.focus_question}</span>
            </li>
          ))}
        </ul>
      </DocsShell>
    );
  }

  // 5. /docs/projects/[projectId]/[exerciseSlug]
  if (slug.length === 3 && slug[0] === "projects") {
    const project = await getLiveProjectById(slug[1]!);
    if (!project) notFound();
    const exercise = (await getLiveExercisesForProject(project.id)).find(
      (e) => e.slug === slug[2]
    );
    if (!exercise) notFound();

    const exDocUrl = canonicalUrl(`/docs/projects/${project.id}/${exercise.slug}`);
    const exJsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "TechArticle",
          headline: `${exercise.order}. ${exercise.title}`,
          description: exercise.prompt_summary,
          url: exDocUrl,
          timeRequired: `PT${exercise.estimated_minutes}M`,
          license: "https://creativecommons.org/licenses/by/4.0/",
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Pure Docs", item: canonicalUrl("/docs") },
            {
              "@type": "ListItem",
              position: 2,
              name: project.title,
              item: canonicalUrl(`/docs/projects/${project.id}`),
            },
            { "@type": "ListItem", position: 3, name: `Exercise ${exercise.order}`, item: exDocUrl },
          ],
        },
      ],
    };

    return (
      <DocsShell
        curriculum={curriculum}
        currentPath={`/docs/projects/${project.id}/${exercise.slug}`}
        breadcrumbs={[
          {
            label: project.title,
            href: `/docs/projects/${project.id}`,
          },
          { label: `Exercise ${exercise.order}` },
        ]}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(exJsonLd) }}
        />
        <p className="font-mono text-xs text-ink-muted">
          Exercise{" "}
          <span className="tabular-nums">
            {String(exercise.order).padStart(2, "0")}
          </span>{" "}
          · Stage: <code>{exercise.stage}</code> ·{" "}
          <span className="tabular-nums">{exercise.estimated_minutes}m</span>{" "}
          · <code>{exercise.runtime_tier}</code> ·{" "}
          <a href={`/tracks/${project.track_id}/${project.id}`}>
            Interactive Project View
          </a>
        </p>

        {exercise.layman_steps && exercise.layman_steps.length > 0 && (
          <section aria-label="In Plain English (Step-by-Step)">
            <h2>In Plain English (Step-by-Step)</h2>
            <ol>
              {exercise.layman_steps.map((step, idx) => (
                <li key={`${idx}-${step.title}`}>
                  <strong>{step.title}:</strong> {step.explanation}
                  {step.analogy ? (
                    <span>
                      {" "}
                      <em>(Analogy: {step.analogy})</em>
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        )}

        <div dangerouslySetInnerHTML={{ __html: exercise.prompt_html }} />

        <h2>Try First</h2>
        <ul>
          {exercise.try_first.map((tf) => (
            <li key={tf}>{tf}</li>
          ))}
        </ul>

        <h2>Explicit Scope Guardrails</h2>
        <ul>
          {exercise.scope_guardrails.map((sg) => (
            <li key={sg}>{sg}</li>
          ))}
        </ul>

        <h2>Verification Spec</h2>
        <p>
          <strong>Mode:</strong> <code>{exercise.verification_spec.mode}</code>{" "}
          · <strong>Command:</strong>{" "}
          <code>{exercise.verification_spec.command}</code>
        </p>
        <ul>
          {exercise.verification_spec.rubric.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="font-mono text-xs text-ink-muted">
          Starter files: {exercise.starter_files.join(", ")} · Test files:{" "}
          {exercise.test_files.join(", ")}
        </p>

        <h2>Concepts Practiced</h2>
        {exercise.concepts.map((cid) => {
          const concept = conceptsById.get(cid);
          if (!concept) return null;
          return (
            <section
              key={concept.id}
              className="mb-4 rounded-[8px] border border-hairline bg-surface p-4"
            >
              <h3 className="!mt-0">
                <a href={`/docs/concepts/${concept.id}`}>{concept.title}</a>
              </h3>
              <p>{concept.definition}</p>
              <div className="space-y-2">
                {concept.quiz.map((q, idx) => (
                  <details
                    key={q.id}
                    className="rounded-[6px] border border-hairline bg-canvas p-2.5"
                  >
                    <summary className="cursor-pointer text-xs font-medium text-ink">
                      Q{idx + 1}. {q.question}
                    </summary>
                    <div className="mt-2 space-y-1 border-t border-hairline pt-2 text-xs text-ink-secondary">
                      <p className="!mb-1">
                        <strong>Expected Answer:</strong> {q.expected_answer}
                      </p>
                      <p className="!mb-1">
                        <strong>Explanation:</strong> {q.explanation}
                      </p>
                      <p className="!mb-0">
                        <strong>Common Misconception:</strong>{" "}
                        {q.common_misconception}
                      </p>
                    </div>
                  </details>
                ))}
              </div>
            </section>
          );
        })}
      </DocsShell>
    );
  }

  // 6. /docs/concepts/[conceptId]
  if (slug.length === 2 && slug[0] === "concepts") {
    const concept = await getLiveConceptById(slug[1]!);
    if (!concept) notFound();

    const referencingExercises = curriculum.exercises
      .filter((e) => e.concepts.includes(concept.id))
      .map((e) => ({
        exercise: e,
        project: projectsById.get(e.project_id),
      }));

    const conceptDocUrl = canonicalUrl(`/docs/concepts/${concept.id}`);
    const conceptJsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "DefinedTerm",
          name: concept.title,
          description: concept.definition,
          url: conceptDocUrl,
          inDefinedTermSet: canonicalUrl("/docs"),
        },
        {
          "@type": "FAQPage",
          mainEntity: concept.quiz.map((q) => ({
            "@type": "Question",
            name: q.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: `${q.expected_answer} — ${q.explanation}`,
            },
          })),
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Pure Docs", item: canonicalUrl("/docs") },
            { "@type": "ListItem", position: 2, name: concept.title, item: conceptDocUrl },
          ],
        },
      ],
    };

    return (
      <DocsShell
        curriculum={curriculum}
        currentPath={`/docs/concepts/${concept.id}`}
        breadcrumbs={[{ label: concept.title }]}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(conceptJsonLd) }}
        />
        <h1>{concept.title}</h1>
        <p>{concept.definition}</p>

        <p className="font-mono text-xs text-ink-muted">
          Tags: {concept.tags.map((t) => `#${t}`).join(" ")}
        </p>

        {concept.layman_steps && concept.layman_steps.length > 0 && (
          <section aria-label="In Plain English (Step-by-Step)">
            <h2>In Plain English (Step-by-Step)</h2>
            <ol>
              {concept.layman_steps.map((step, idx) => (
                <li key={`${idx}-${step.title}`}>
                  <strong>{step.title}:</strong> {step.explanation}
                  {step.analogy ? (
                    <span>
                      {" "}
                      <em>(Analogy: {step.analogy})</em>
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        )}

        <h2>Vetted Human Sources</h2>
        <ul>
          {concept.sources.map((ref) => {
            const src = sourcesById.get(ref.source_id);
            return (
              <li key={`${ref.source_id}-${ref.section}`}>
                <a href={`/docs/sources#${ref.source_id}`}>
                  <strong>{src?.title ?? ref.source_id}</strong>
                </a>{" "}
                — {ref.section}
                {ref.url ? (
                  <>
                    {" "}
                    (
                    <a href={ref.url} target="_blank" rel="noopener noreferrer">
                      Direct Link
                    </a>
                    )
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>

        {referencingExercises.length > 0 && (
          <>
            <h2>Practiced In</h2>
            <ul>
              {referencingExercises.map(({ exercise, project }) => (
                <li key={exercise.id}>
                  <a
                    href={`/docs/projects/${exercise.project_id}/${exercise.slug}`}
                  >
                    {project?.title ?? exercise.project_id} — {exercise.order}.{" "}
                    {exercise.title}
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        <h2>Diagnostic Quiz</h2>
        <div className="space-y-3">
          {concept.quiz.map((q, idx) => (
            <details
              key={q.id}
              className="rounded-[6px] border border-hairline bg-surface p-3"
            >
              <summary className="cursor-pointer text-sm font-medium text-ink">
                <span className="font-mono tabular-nums text-ink-muted">
                  Q{idx + 1}.
                </span>{" "}
                {q.question}
              </summary>
              <div className="mt-2.5 space-y-1.5 border-t border-hairline pt-2.5 text-xs text-ink-secondary">
                <p className="!mb-1">
                  <strong>Expected Answer:</strong> {q.expected_answer}
                </p>
                <p className="!mb-1">
                  <strong>Explanation:</strong> {q.explanation}
                </p>
                <p className="!mb-0">
                  <strong>Common Misconception:</strong>{" "}
                  {q.common_misconception}
                </p>
              </div>
            </details>
          ))}
        </div>
      </DocsShell>
    );
  }

  notFound();
}
