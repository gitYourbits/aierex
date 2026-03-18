import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, BookOpen, Database, FileText, Zap } from "lucide-react";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Knowledgebase } from "@/types";
import { SkeletonList } from "@/components/shared/StateComponents";

type AuthorInfo = { author_id: string; name: string; trust_score?: number; trust_tier?: string };

export default function PublicAuthorPage() {
  const { author_id } = useParams<{ author_id: string }>();
  const navigate = useNavigate();
  const [author, setAuthor] = useState<AuthorInfo | null>(null);
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!author_id) {
      setLoading(false);
      return;
    }
    Promise.all([
      knowledgebaseService.getPublicLanding(),
      knowledgebaseService.getPublicKnowledgebases(),
    ])
      .then(([landing, allKbs]) => {
        const found = landing.hot_authors?.find((a) => a.author_id === author_id);
        if (found) {
          setAuthor({
            author_id: found.author_id,
            name: found.name,
            trust_score: found.trust_score,
            trust_tier: found.trust_tier,
          });
        } else {
          setAuthor({ author_id, name: "Author", trust_score: 50 });
        }
        const byOwner = allKbs.filter((kb) => String(kb.owner_id) === author_id);
        setKbs(byOwner);
      })
      .catch(() => {
        setAuthor(author_id ? { author_id, name: "Author", trust_score: 50 } : null);
        setKbs([]);
      })
      .finally(() => setLoading(false));
  }, [author_id]);

  if (!author_id) {
    return (
      <div className="min-h-screen bg-background p-6">
        <p className="text-sm text-muted-foreground">Invalid author.</p>
        <Link to="/" className="text-sm text-primary mt-2 inline-block">Back to home</Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-6 max-w-4xl mx-auto">
        <SkeletonList count={6} />
      </div>
    );
  }

  const reputation = Math.min(1, Math.max(0, ((author?.trust_score ?? 0) / 100)));
  const totalDocs = kbs.reduce((n, kb) => n + (kb.doc_count ?? 0), 0);
  const totalQueries = kbs.reduce((n, kb) => n + (kb.query_count ?? 0), 0);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="max-w-4xl mx-auto flex items-center justify-between h-14 px-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <Link to="/" className="text-sm font-medium text-foreground">ExpertEase</Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Profile hero */}
        <div className="rounded-xl border bg-card p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center text-2xl font-bold text-foreground shrink-0">
            {(author?.name ?? "A").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold truncate">{author?.name ?? "Author"}</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Public profile · Read-only</p>
            <p className="text-sm font-medium mt-2">Reputation: {reputation.toFixed(2)}</p>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4">
          <div className="rounded-xl border bg-card p-4 text-center">
            <div className="flex justify-center"><Database className="h-5 w-5 text-primary" /></div>
            <p className="text-2xl font-bold mt-2">{kbs.length}</p>
            <p className="text-xs text-muted-foreground">Knowledgebases</p>
          </div>
          <div className="rounded-xl border bg-card p-4 text-center">
            <div className="flex justify-center"><FileText className="h-5 w-5 text-primary" /></div>
            <p className="text-2xl font-bold mt-2">{totalDocs}</p>
            <p className="text-xs text-muted-foreground">Documents</p>
          </div>
          <div className="rounded-xl border bg-card p-4 text-center">
            <div className="flex justify-center"><Zap className="h-5 w-5 text-primary" /></div>
            <p className="text-2xl font-bold mt-2">{totalQueries}</p>
            <p className="text-xs text-muted-foreground">Queries</p>
          </div>
        </div>

        {/* Authored KBs */}
        <div>
          <h2 className="text-lg font-semibold mb-4">Knowledgebases</h2>
          {kbs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No public knowledgebases yet.</p>
          ) : (
            <div className="space-y-3">
              {kbs.map((kb) => (
                <button
                  key={kb.kb_id}
                  type="button"
                  onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                  className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex items-center gap-3"
                >
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <BookOpen className="h-5 w-5 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{kb.name}</p>
                    <p className="text-sm text-muted-foreground line-clamp-1">{kb.description || kb.domain}</p>
                    <p className="text-xs text-muted-foreground mt-1">{kb.doc_count ?? 0} docs · {kb.query_count ?? 0} queries</p>
                  </div>
                  <span className="text-xs font-medium text-primary shrink-0">View</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pt-4 border-t">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">Back to home</Link>
        </div>
      </main>
    </div>
  );
}
