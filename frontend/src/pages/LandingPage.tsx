import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { authService } from "@/services/authService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { queryService } from "@/services/queryService";

export default function LandingPage() {
  const [publicData, setPublicData] = useState<{ hot_kbs: Array<{ kb_id: string; name: string; domain: string; tags?: string[] }>; hot_authors: Array<{ author_id: string; name: string }>; discussion_topics: Array<{ topic: string; score: number }> }>({ hot_kbs: [], hot_authors: [], discussion_topics: [] });
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  if (authService.isAuthenticated()) {
    const user = authService.getCurrentUser();
    return <Navigate to={user.role === "author" || user.role === "expert" ? "/author/dashboard" : "/reader/feed"} replace />;
  }

  useEffect(() => {
    knowledgebaseService.getPublicLanding().then(setPublicData).catch(() => setPublicData({ hot_kbs: [], hot_authors: [], discussion_topics: [] }));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    try {
      const result = await queryService.askPublicGuide(query.trim());
      setAnswer(result.answer);
    } catch {
      setAnswer("Unable to answer right now.");
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background via-background to-muted/40 flex flex-col">
      <main className="mx-auto w-full max-w-6xl px-6 py-16 md:py-24 flex-1">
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
            <Link to="/explore/tenants" className="rounded border bg-background px-4 py-2">
              Explore tenants
            </Link>
          </div>
          <form onSubmit={submit} className="mt-6 space-y-2">
            <input
              className="w-full border rounded-lg px-3 py-2 bg-background"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask Expertease guide about platform and trends..."
            />
            {answer && <p className="text-sm text-muted-foreground">{answer}</p>}
          </form>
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
        {publicData.hot_kbs.some((kb) => kb.tags?.includes("seeded")) && (
          <div className="mt-6 rounded-xl border border-amber-300/40 bg-amber-50/60 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
            Demo seed content is visible on this environment for testing. It is intentionally marked so it can be removed during production cutover.
          </div>
        )}
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          <section className="rounded-xl border bg-card p-5">
            <h3 className="font-semibold text-sm">Hot KBs</h3>
            <ul className="mt-2 text-sm text-muted-foreground space-y-1">
              {publicData.hot_kbs.slice(0, 5).map((kb) => (
                <li key={kb.kb_id}>
                  {kb.name}
                  {kb.tags?.includes("seeded") ? " (demo)" : ""}
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h3 className="font-semibold text-sm">Top Authors</h3>
            <ul className="mt-2 text-sm text-muted-foreground space-y-1">
              {publicData.hot_authors.slice(0, 5).map((author) => (
                <li key={author.author_id}>{author.name}</li>
              ))}
            </ul>
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h3 className="font-semibold text-sm">Discussion Topics</h3>
            <ul className="mt-2 text-sm text-muted-foreground space-y-1">
              {publicData.discussion_topics.slice(0, 6).map((topic) => (
                <li key={topic.topic}>{topic.topic}</li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <footer className="border-t subtle-divider bg-background/80 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-6 py-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">Expertease</p>
            <p className="text-xs text-muted-foreground mt-1">
              Trusted knowledge execution for authors, readers, and evidence-first collaboration.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            <Link to="/explore/tenants" className="text-muted-foreground hover:text-foreground transition-colors">
              Explore tenants
            </Link>
            <Link to="/login" className="text-muted-foreground hover:text-foreground transition-colors">
              Sign in
            </Link>
            <Link to="/signup" className="text-muted-foreground hover:text-foreground transition-colors">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

