import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Lock,
  LogIn,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  AdminCmsWorkbench,
  AdminSignOutButton,
} from "@/components/admin/AdminCmsWorkbench";
import {
  getAuth0ConfigStatus,
  getSessionFromCookies,
  isAuth0Configured,
  requireAdminSession,
} from "@/lib/auth0";
import {
  loadCurriculumSnapshot,
  validateCurriculumSnapshot,
} from "@/lib/curriculum-db";
import { isD1Configured, isD1RestConfigured } from "@/lib/d1-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Curriculum CMS — ShipMap Admin",
  robots: { index: false, follow: false },
};

function ConfigRow({
  label,
  configured,
}: {
  label: string;
  configured: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-3 py-2 text-xs">
      <span className="font-mono text-ink-secondary">{label}</span>
      <span
        className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-medium ${
          configured
            ? "border-pass/40 bg-surface text-pass"
            : "border-hairline bg-surface text-ink-muted"
        }`}
      >
        {configured ? (
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : (
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
        )}
        <span>{configured ? "Configured" : "Not Configured"}</span>
      </span>
    </div>
  );
}

export default async function AdminPage() {
  const auth0Configured = isAuth0Configured();
  const auth0Status = getAuth0ConfigStatus();
  const d1Configured = isD1Configured();
  const d1RestConfigured = isD1RestConfigured();

  if (!auth0Configured) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <section
          data-testid="admin-unconfigured-card"
          aria-label="Admin CMS setup status"
          className="space-y-4 rounded-[8px] border border-hairline bg-surface p-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-hairline bg-canvas text-ink-secondary">
              <Database className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-ink">
                Curriculum CMS — Auth0 &amp; D1 Setup Required
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                This deployment is running in graceful Guest Mode because Auth0
                authentication environment variables are not configured. All
                tracks, Pure Docs, WASM Studio, and FSRS Daily Review remain
                100% accessible locally without signing in.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Server Configuration Status
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <ConfigRow label="AUTH0_DOMAIN" configured={auth0Status.hasDomain} />
              <ConfigRow
                label="AUTH0_CLIENT_ID"
                configured={auth0Status.hasClientId}
              />
              <ConfigRow
                label="AUTH0_CLIENT_SECRET"
                configured={auth0Status.hasClientSecret}
              />
              <ConfigRow label="AUTH0_SECRET" configured={auth0Status.hasSecret} />
              <ConfigRow
                label="ADMIN_EMAILS"
                configured={auth0Status.adminEmailsCount > 0}
              />
              <ConfigRow
                label="CLOUDFLARE_D1_REST"
                configured={d1RestConfigured}
              />
              <ConfigRow
                label="D1_OR_SQLITE_ACTIVE"
                configured={d1Configured}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Return to Explorer</span>
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const session = await getSessionFromCookies();
  if (!session) {
    return (
      <main className="mx-auto max-w-lg px-4 py-10 sm:px-6">
        <section
          data-testid="admin-signin-card"
          aria-label="Admin sign in"
          className="space-y-4 rounded-[8px] border border-hairline bg-surface p-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-hairline bg-canvas text-accent">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-ink">
                ShipMap Curriculum CMS
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Sign in with an allowlisted administrator account to inspect DAG
                integrity, edit curriculum tracks/projects/exercises/concepts,
                and export D1 backups.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <a
              href="/api/auth/login?connection=google-oauth2&returnTo=/admin"
              data-testid="admin-google-signin-link"
              className="inline-flex w-full items-center justify-center gap-2 rounded-[6px] border border-accent bg-accent px-3 py-2 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Continue with Google (Auth0)</span>
            </a>
            <a
              href="/api/auth/login?returnTo=/admin"
              data-testid="admin-auth0-signin-link"
              className="inline-flex w-full items-center justify-center gap-2 rounded-[6px] border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sign In with Auth0</span>
            </a>
          </div>

          <div className="border-t border-hairline pt-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Return to Explorer</span>
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const adminAuth = await requireAdminSession();
  if (!adminAuth.ok) {
    return (
      <main className="mx-auto max-w-lg px-4 py-10 sm:px-6">
        <section
          data-testid="admin-unauthorized-card"
          aria-label="Unauthorized administrator access"
          className="space-y-4 rounded-[8px] border border-fail/40 bg-surface p-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-fail/40 bg-canvas text-fail">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-fail">
                403 Unauthorized
              </div>
              <h1 className="mt-0.5 text-base font-semibold text-ink">
                Administrator Access Required
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Your signed-in account{" "}
                <span className="font-mono text-ink">
                  {session.email ?? session.sub}
                </span>{" "}
                does not have administrator privileges for{" "}
                <code className="font-mono">/admin</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
            <AdminSignOutButton />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Return to Explorer</span>
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (!d1Configured) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <section
          data-testid="admin-db-unconfigured-card"
          aria-label="Database setup required"
          className="space-y-4 rounded-[8px] border border-hairline bg-surface p-5"
        >
          <h1 className="text-base font-semibold text-ink">
            Curriculum Database Not Configured
          </h1>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Configure Cloudflare D1 credentials or{" "}
            <code className="font-mono">SHIPMAP_SQLITE_PATH</code> before
            opening the CMS.
          </p>
        </section>
      </main>
    );
  }

  const snapshot = await loadCurriculumSnapshot();
  const validation = validateCurriculumSnapshot(snapshot);

  return (
    <AdminCmsWorkbench
      initialSnapshot={snapshot}
      initialValidation={validation}
      user={adminAuth.user}
    />
  );
}
