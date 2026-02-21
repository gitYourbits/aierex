import { Link, Navigate } from "react-router-dom";
import { authService } from "@/services/authService";

export default function LandingPage() {
  if (authService.isAuthenticated()) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background via-background to-muted/40">
      <main className="mx-auto max-w-6xl px-6 py-16 md:py-24">
        <div className="rounded-2xl border bg-card/70 p-8 shadow-sm backdrop-blur md:p-12">
          <span className="inline-flex rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground">
            Knowledge Execution Platform
          </span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight md:text-5xl">
            Build, validate, and deliver trusted AI knowledge
          </h1>
          <p className="mt-4 max-w-3xl text-muted-foreground">
            Expertease helps teams create knowledgebases, run evidence-grounded AI queries, and continuously improve trust with
            community validation and operational controls.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/signup" className="rounded bg-primary px-4 py-2 text-primary-foreground shadow-sm">
              Start building
            </Link>
            <Link to="/login" className="rounded border bg-background px-4 py-2">
              Sign in
            </Link>
            <Link to="/knowledgebases" className="rounded border bg-background px-4 py-2">
              Explore knowledgebases
            </Link>
          </div>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <section className="rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Creator dashboard</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Manage your KBs, ingestion status, and trust signals from a single control surface.
            </p>
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h2 className="font-semibold">AI query studio</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Ask complex questions with evidence bundles, confidence, and contradiction handling.
            </p>
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Trust and governance</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Track validation, drift, disputes, and operational telemetry in production mode.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

