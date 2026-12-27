import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  BookText,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  ExternalLink,
  FolderGit2,
  GitFork,
  Layers,
  Lightbulb,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { ConceptQuizPreview } from "@/components/ConceptQuizPreview";
import { StageBadge, StartHereBadge } from "@/components/StageBadge";
import {
  formatRuntimeTier,
  getLiveCurriculum,
  getLiveExercisesForProject,
  getLiveProjectById,
  getLiveTrackById,
} from "@/lib/curriculum-service";
import { canonicalUrl, serializeJsonLd } from "@/lib/site";
import type { Concept, SourceEntry } from "@/lib/types";

export const revalidate = 60;
export const dynamicParams = true;

interface ProjectPageProps {
  params: Promise<{
    track: string;
    project: string;
  }>;
}

export async function generateStaticParams() {
  const curriculum = await getLiveCurriculum();
  return curriculum.projects.map((p) => ({
    track: p.track_id,
    project: p.id,
  }));
}

export async function generateMetadata({
  params,
}: ProjectPageProps): Promise<Metadata> {
  const { track: trackId, project: projectId } = await params;
  const project = await getLiveProjectById(projectId);
  if (!project) {
    return { title: "Project Not Found" };
  }
  const canonical = canonicalUrl(`/tracks/${trackId}/${project.id}`);
  return {
    title: project.title,
    description: project.first_pass,
    alternates: {
      canonical,
    },
    openGraph: {
      type: "article",
      url: canonical,
      title: project.title,
      description: project.first_pass,
    },
  };
}

export default async function ProjectOverviewPage({
  params,
}: ProjectPageProps) {
  const { track: trackId, project: projectId } = await params;
  const curriculum = await getLiveCurriculum();
  const track = await getLiveTrackById(trackId);
  const project = await getLiveProjectById(projectId);

  if (!track || !project || project.track_id !== track.id) {
    notFound();
  }

  const exercises = await getLiveExercisesForProject(project.id);
  const totalMinutes = exercises.reduce(
    (sum, ex) => sum + ex.estimated_minutes,
    0
  );
  const conceptsById = new Map<string, Concept>(
    curriculum.concepts.map((c) => [c.id, c])
  );
  const sourcesById: Record<string, SourceEntry> = Object.fromEntries(
    curriculum.sources.map((s) => [s.id, s])
  );
  const projectMap = new Map(curriculum.projects.map((p) => [p.id, p]));
  const trackStarterId =
    track.projects.find((pid) => projectMap.get(pid)?.stage === "first_principles") ??
    track.projects.find((pid) => projectMap.get(pid)?.stage === "beginner");
  const isStartHere =
    trackStarterId === project.id ||
    (project.stage === "first_principles" && project.builds_on.length === 0);
  const projectUrl = canonicalUrl(`/tracks/${track.id}/${project.id}`);
  const projectJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LearningResource",
        name: project.title,
        description: project.first_pass,
        url: projectUrl,
        educationalLevel: project.difficulty,
        learningResourceType: "Engineering Project",
        timeRequired: `PT${project.estimated_hours}H`,
        license: "https://creativecommons.org/licenses/by/4.0/",
        isPartOf: {
          "@type": "Course",
          name: `Track ${track.number}: ${track.title}`,
          url: canonicalUrl(`/docs/tracks/${track.id}`),
        },
        teaches: project.stack,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "ShipMap", item: canonicalUrl("/") },
          {
            "@type": "ListItem",
            position: 2,
            name: `Track ${track.number}: ${track.title}`,
            item: canonicalUrl(`/docs/tracks/${track.id}`),
          },
          { "@type": "ListItem", position: 3, name: project.title, item: projectUrl },
        ],
      },
    ],
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(projectJsonLd) }}
      />
      {/* Top navigation & exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <Link
            href={`/?track=${encodeURIComponent(track.id)}`}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 py-1 font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Track {track.number}: {track.title}
            </span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {exercises.length > 0 && (
            <Link
              href={`/studio/${project.id}/${exercises[0]!.slug}`}
              className="inline-flex items-center gap-1.5 rounded-[6px] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover"
            >
              <Code2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Launch Studio</span>
            </Link>
          )}
          <Link
            href={`/docs/projects/${project.id}`}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-border-strong"
          >
            <BookText className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Read in Pure Docs</span>
          </Link>
          <a
            href="/exports/shipmap-markdown.zip"
            download="shipmap-markdown.zip"
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Markdown ZIP</span>
          </a>
          <a
            href="/exports/shipmap-obsidian.zip"
            download="shipmap-obsidian.zip"
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Obsidian ZIP</span>
          </a>
        </div>
      </div>

      {/* Project Header & Metadata Strip */}
      <section className="rounded-[8px] border border-hairline bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-ink-secondary">
            TRACK {track.number}
          </span>
          {isStartHere ? <StartHereBadge /> : null}
          <StageBadge stage={project.stage} />
          <span className="rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
            {formatRuntimeTier(project.runtime_tier)}
          </span>
        </div>

        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-ink">
          {project.title}
        </h1>

        {project.plain_english_summary ? (
          <div className="mt-3 rounded-[6px] border border-hairline bg-canvas p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
              <span>In Plain English</span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              {project.plain_english_summary}
            </p>
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-hairline py-2.5 font-mono text-xs tabular-nums text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>
              {project.estimated_hours}h total ({totalMinutes}m exercises)
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>{exercises.length} sequential exercises</span>
          </span>
          <span>Stack: {project.stack.join(" · ")}</span>
        </div>

        {/* Builds On */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Builds On:</span>
          </span>
          {project.builds_on.length === 0 ? (
            <span className="text-xs text-ink-secondary">
              No prerequisite projects (Track 00 entry project)
            </span>
          ) : (
            project.builds_on.map((depId) => {
              const dep = projectMap.get(depId);
              if (!dep) return null;
              return (
                <Link
                  key={dep.id}
                  href={`/tracks/${dep.track_id}/${dep.id}`}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-accent hover:border-border-strong"
                >
                  <span>{dep.title}</span>
                </Link>
              );
            })
          )}
        </div>

        <div
          className="docs-prose mt-5 border-t border-hairline pt-4"
          dangerouslySetInnerHTML={{ __html: project.overview_html }}
        />
      </section>

      {/* First Pass & Final Capstone */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="min-w-0 rounded-[8px] border border-hairline bg-surface p-4 sm:p-5">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-accent">
            First Pass (Minimum Viable Scope)
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            {project.first_pass}
          </p>
        </div>

        <div className="min-w-0 rounded-[8px] border border-hairline bg-surface p-4 sm:p-5">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-pass">
            Final Capstone Integration
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            {project.final_capstone}
          </p>
        </div>
      </section>

      {/* Exercise Sequence */}
      <section aria-label="Exercise sequence" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight text-ink">
            Exercise Sequence
          </h2>
          <span className="font-mono text-xs tabular-nums text-ink-muted">
            {exercises.length} steps
          </span>
        </div>

        {exercises.map((ex) => {
          const exConcepts = ex.concepts
            .map((cid) => conceptsById.get(cid))
            .filter((c): c is Concept => Boolean(c));

          return (
            <article
              key={ex.id}
              id={ex.slug}
              className="rounded-[8px] border border-hairline bg-surface p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-ink-muted">
                    <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-semibold text-ink">
                      EXERCISE {String(ex.order).padStart(2, "0")}
                    </span>
                    <StageBadge stage={ex.stage} compact />
                    <span>{ex.estimated_minutes} min</span>
                    <span>·</span>
                    <span>{formatRuntimeTier(ex.runtime_tier)}</span>
                  </div>
                  <h3 className="mt-1.5 text-lg font-semibold text-ink">
                    {ex.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/studio/${project.id}/${ex.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-[6px] bg-accent px-2.5 py-1 text-xs font-medium text-accent-ink hover:bg-accent-hover"
                  >
                    <Code2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Open in Studio</span>
                  </Link>
                  <Link
                    href={`/docs/projects/${project.id}/${ex.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>Docs Page</span>
                  </Link>
                </div>
              </div>

              {/* Problem Statement & Expected Behavior */}
              <div
                className="docs-prose mt-4"
                dangerouslySetInnerHTML={{ __html: ex.prompt_html }}
              />

              {/* Try First & Explicit Scope Guardrails */}
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="min-w-0 rounded-[6px] border border-hairline bg-canvas p-3.5">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
                    Try First
                  </div>
                  <ul className="mt-2 space-y-2 text-xs leading-relaxed text-ink-secondary">
                    {ex.try_first.map((item) => (
                      <li key={item} className="border-l-2 border-accent pl-2.5">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="min-w-0 rounded-[6px] border border-hairline bg-canvas p-3.5">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-warn">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Explicit Scope Guardrails</span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                    {ex.scope_guardrails.map((item) => (
                      <li key={item} className="list-disc ml-4">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Verification Spec */}
              <div className="mt-4 rounded-[6px] border border-hairline bg-subtle p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">
                    <Terminal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>Verification Spec ({ex.verification_spec.mode})</span>
                  </div>
                  <code className="max-w-full break-all rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-xs text-ink">
                    {ex.verification_spec.command}
                  </code>
                </div>
                <ul className="mt-2.5 space-y-1 text-xs text-ink-secondary">
                  {ex.verification_spec.rubric.map((r) => (
                    <li key={r} className="flex items-start gap-1.5">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pass"
                        aria-hidden="true"
                      />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2.5 flex flex-wrap gap-3 border-t border-hairline pt-2 font-mono text-[11px] text-ink-muted">
                  <span>Starter: {ex.starter_files.join(", ")}</span>
                  <span>Tests: {ex.test_files.join(", ")}</span>
                </div>
              </div>

              {/* Linked Concepts & 3-Question Diagnostic Quiz Preview */}
              <div className="mt-5">
                <h4 className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Linked Concepts &amp; Diagnostic Quiz ({exConcepts.length})
                </h4>
                <ConceptQuizPreview
                  concepts={exConcepts}
                  sourcesById={sourcesById}
                />
              </div>
            </article>
          );
        })}
      </section>

      {/* Read & Investigate */}
      <section className="rounded-[8px] border border-hairline bg-surface p-5">
        <div className="flex items-center gap-2">
          <FolderGit2 className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2 className="text-base font-semibold text-ink">
            Read &amp; Investigate (Production Codebases)
          </h2>
        </div>
        <div className="mt-3 space-y-3">
          {project.read_and_investigate.map((ri) => (
            <div
              key={ri.repo}
              className="rounded-[6px] border border-hairline bg-canvas p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-ink">
                  {ri.repo}
                </span>
                <a
                  href={ri.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-xs text-accent underline underline-offset-2"
                >
                  <span>Inspect Repository</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ri.target_paths.map((tp) => (
                  <code
                    key={tp}
                    className="max-w-full break-all rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary"
                  >
                    {tp}
                  </code>
                ))}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                <strong className="text-ink">Focus Question: </strong>
                {ri.focus_question}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
