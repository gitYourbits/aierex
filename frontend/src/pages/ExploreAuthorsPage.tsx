import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { PublicAuthorCard } from "@/types";
import { SkeletonList } from "@/components/shared/StateComponents";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";

export default function ExploreAuthorsPage() {
  const [authors, setAuthors] = useState<PublicAuthorCard[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    knowledgebaseService
      .getPublicAuthors()
      .then(setAuthors)
      .catch(() => setAuthors([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <main className="max-w-4xl mx-auto px-4 py-8">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </Link>
        <h1 className="text-2xl font-bold mb-2">Explore authors</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Public channels: each opted-in author&apos;s knowledgebases live under their account. Subscribe from any KB page.
        </p>
        {loading ? (
          <SkeletonList count={4} />
        ) : authors.length === 0 ? (
          <p className="text-sm text-muted-foreground">No public authors yet. Check back after creators opt in.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {authors.map((author) => (
              <button
                key={author.user_id}
                type="button"
                onClick={() => navigate(`/public/authors/${author.user_id}`)}
                className="border rounded-lg p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
              >
                <h3 className="font-medium">{author.name}</h3>
                <AuthorReputationSubline score={author.reputation_score} className="mt-1" />
                {author.bio ? (
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{author.bio}</p>
                ) : null}
                <div className="flex items-center gap-3 mt-3 text-xs text-muted-foreground flex-wrap">
                  <span>{author.kb_count ?? 0} public KBs</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>
      <footer className="border-t bg-background">
        <div className="max-w-6xl mx-auto px-4 py-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">Expertease</p>
            <p className="text-xs text-muted-foreground mt-1">
              Trusted knowledge execution for authors, readers, and evidence-first collaboration.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            <Link to="/" className="text-muted-foreground hover:text-foreground transition-colors">Home</Link>
            <Link to="/login" className="text-muted-foreground hover:text-foreground transition-colors">Sign in</Link>
            <Link to="/signup" className="text-muted-foreground hover:text-foreground transition-colors">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
