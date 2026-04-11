import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { PublicAuthorCard } from "@/types";
import { SkeletonList } from "@/components/shared/StateComponents";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { PublicMarketingShell } from "@/components/layout/PublicMarketingShell";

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
    <PublicMarketingShell>
      <div className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="mb-2 text-2xl font-medium">Explore authors</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Public channels: each opted-in author&apos;s knowledgebases live under their account. Subscribe from any KB page.
        </p>
        {loading ? (
          <SkeletonList count={4} />
        ) : authors.length === 0 ? (
          <p className="text-sm text-muted-foreground">No public authors yet. Check back after creators opt in.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {authors.map((author) => (
              <button
                key={author.user_id}
                type="button"
                onClick={() => navigate(`/public/authors/${author.user_id}`)}
                className="rounded-lg border border-border/80 bg-card/90 p-4 text-left shadow-sm backdrop-blur-sm transition-colors hover:border-primary/40 hover:bg-primary/5 dark:bg-card/70"
              >
                <h3 className="font-medium">{author.name}</h3>
                <AuthorReputationSubline score={author.reputation_score} className="mt-1" />
                {author.bio ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{author.bio}</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span>{author.kb_count ?? 0} public KBs</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </PublicMarketingShell>
  );
}
