import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BookText, Cpu, ShieldCheck, Terminal } from "lucide-react";

export const metadata: Metadata = {
  title: "Focus Studio (Phase 2)",
  description:
    "Phase 2 isolated in-browser WASM workbench with COOP/COEP cross-origin isolation.",
};

interface StudioPageProps {
  params: Promise<{
    slug?: string[];
  }>;
}

export default async function StudioPlaceholderPage({ params }: StudioPageProps) {
  const { slug = [] } = await params;

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
      <div className="rounded-[8px] border border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-accent/40 bg-accent-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>COOP / COEP Isolated Origin</span>
          </span>
          <span className="rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
            Phase 2 Scope
          </span>
        </div>

        <h1 className="mt-3 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
          Focus Studio Workbench
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          Focus Studio is scheduled for Phase 2. This route enforces{" "}
          <code className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-xs text-ink">
            Cross-Origin-Opener-Policy: same-origin
          </code>{" "}
          and{" "}
          <code className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-xs text-ink">
            Cross-Origin-Embedder-Policy: require-corp
          </code>{" "}
          so <code className="font-mono text-xs">SharedArrayBuffer</code> is
          available for Pyodide and WebContainers WASM execution without
          imposing COEP constraints on Explorer or Pure Docs.
        </p>

        {slug.length > 0 && (
          <p className="mt-2 font-mono text-xs text-ink-muted">
            Requested studio target: <code>/studio/{slug.join("/")}</code>
          </p>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[6px] border border-hairline bg-canvas p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Cpu className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Phase 2 Runtime</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              Split-pane prompt, CodeMirror editor, deterministic test runner,
              and verification receipts.
            </p>
          </div>
          <div className="rounded-[6px] border border-hairline bg-canvas p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Terminal className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Phase 1 Available Now</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              Browse all exercises, starter files, test suites, and human
              sources in Explorer and Pure Docs.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-[6px] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Explorer</span>
          </Link>
          <Link
            href="/docs"
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
          >
            <BookText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Pure Docs</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
