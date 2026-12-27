import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Code2,
  Cpu,
  Database,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { StageBadge } from "@/components/StageBadge";
import { StudioIndexStatus } from "@/components/studio/StudioIndexStatus";
import { getLiveStudioIndexEntries } from "@/lib/curriculum-service";
import type { RuntimeCapabilities } from "@/lib/studio-types";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Focus Studio",
  description:
    "Deterministic engineering workbench with COOP/COEP cross-origin isolation for in-browser WASM pytest, PGlite SQL, WebContainers, and Local CLI verification.",
};

interface RuntimeBadgeDescriptor {
  label: string;
  kind: "primary" | "secondary";
}

function describeRuntimeBadges(
  runtime: RuntimeCapabilities
): RuntimeBadgeDescriptor[] {
  const badges: RuntimeBadgeDescriptor[] = [];
  if (runtime.supportsPyodide) {
    badges.push({
      label: runtime.requiredPythonPackages.includes("pydantic")
        ? "Pyodide (pytest + pydantic)"
        : "Pyodide (pytest)",
      kind: runtime.primary === "pyodide" ? "primary" : "secondary",
    });
  }
  if (runtime.supportsPGlite) {
    badges.push({
      label: "PGlite SQL",
      kind: "secondary",
    });
  }
  if (runtime.supportsWebContainer) {
    badges.push({
      label: "WebContainers (Node/TS)",
      kind: runtime.primary === "webcontainer" ? "primary" : "secondary",
    });
  }
  if (runtime.supportsLocalCli) {
    badges.push({
      label: "Local CLI",
      kind: runtime.primary === "local_cli" ? "primary" : "secondary",
    });
  }
  return badges;
}

export default async function StudioIndexPage() {
  const entries = await getLiveStudioIndexEntries();

  const groupedByProject = new Map<
    string,
    {
      track: (typeof entries)[number]["track"];
      project: (typeof entries)[number]["project"];
      items: typeof entries;
    }
  >();

  for (const entry of entries) {
    const existing = groupedByProject.get(entry.project.id);
    if (existing) {
      existing.items.push(entry);
    } else {
      groupedByProject.set(entry.project.id, {
        track: entry.track,
        project: entry.project,
        items: [entry],
      });
    }
  }

  const projectGroups = Array.from(groupedByProject.values());
  const totalMinutes = entries.reduce(
    (sum, item) => sum + item.exercise.estimated_minutes,
    0
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <section className="rounded-[8px] border border-hairline bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-accent/40 bg-accent-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>COOP / COEP Isolated Workbench</span>
          </span>
          <span className="rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
            {projectGroups.length} projects · {entries.length} exercises ·{" "}
            {Math.round(totalMinutes / 60)}h total
          </span>
        </div>

        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-ink">
          Focus Studio
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-secondary">
          Select an exercise to open the three-pane engineering workbench:
          specification, linked concepts, diagnostic quiz, local-first
          Markdown notes, multi-file CodeMirror editor, and deterministic
          Pyodide, PGlite, WebContainers, or Local CLI verification.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-hairline pt-3 font-mono text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Pyodide WASM pytest</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>PGlite PostgreSQL WASM</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Code2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>WebContainers Node/TS</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Local CLI Verification</span>
          </span>
        </div>
      </section>

      {/* Project & Exercise Index */}
      <section aria-label="Studio projects and exercises" className="space-y-5">
        {projectGroups.map(({ track, project, items }) => {
          const projectMinutes = items.reduce(
            (sum, i) => sum + i.exercise.estimated_minutes,
            0
          );
          return (
            <article
              key={project.id}
              className="rounded-[8px] border border-hairline bg-surface p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-semibold tabular-nums text-ink-secondary">
                      TRACK {track.number}
                    </span>
                    <StageBadge stage={project.stage} />
                    <span className="rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 uppercase text-ink-muted">
                      {project.difficulty}
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {items.length} exercises · {projectMinutes} min
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold tracking-tight text-ink">
                    {project.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-ink-secondary sm:text-sm">
                    {project.first_pass}
                  </p>
                </div>

                <Link
                  href={`/tracks/${track.id}/${project.id}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
                >
                  <span>Project Spec</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-3.5 grid gap-3 md:grid-cols-3">
                {items.map(({ exercise, runtime }) => {
                  const badges = describeRuntimeBadges(runtime);
                  return (
                    <div
                      key={exercise.id}
                      className="flex min-w-0 flex-col justify-between rounded-[6px] border border-hairline bg-canvas p-3.5"
                    >
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-ink-muted">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-semibold text-ink">
                              EX {String(exercise.order).padStart(2, "0")}
                            </span>
                            <StudioIndexStatus
                              exerciseId={`${project.id}/${exercise.slug}`}
                            />
                          </div>
                          <span className="inline-flex items-center gap-1">
                            <Clock
                              className="h-3 w-3 text-accent"
                              aria-hidden="true"
                            />
                            <span>{exercise.estimated_minutes}m</span>
                          </span>
                        </div>

                        <h3 className="text-sm font-semibold leading-snug text-ink">
                          {exercise.title}
                        </h3>

                        <div className="flex flex-wrap gap-1.5">
                          {badges.map((badge) => (
                            <span
                              key={badge.label}
                              className={`rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] ${
                                badge.kind === "primary"
                                  ? "border-accent/40 bg-accent-subtle font-medium text-accent"
                                  : "border-hairline bg-subtle text-ink-secondary"
                              }`}
                            >
                              {badge.label}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-3 border-t border-hairline pt-2.5">
                        <Link
                          href={`/studio/${project.id}/${exercise.slug}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-[6px] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover"
                        >
                          <span>Open in Studio</span>
                          <ArrowRight
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
