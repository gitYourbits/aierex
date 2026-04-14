import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Database, FileText, Zap, Users, Shield, MessageCircleMore, CheckCircle2 } from "lucide-react";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import type { Knowledgebase } from "@/types";
import { SkeletonList } from "@/components/shared/StateComponents";
import { publicAuthorService, type PublicAuthorProfile } from "@/services/publicAuthorService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { PLATFORM_NAME } from "@/constants/branding";
import { resolveMediaUrl } from "@/utils/mediaUrl";
import { Button } from "@/components/ui/button";

export default function PublicAuthorPage() {
  const { author_id } = useParams<{ author_id: string }>();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<PublicAuthorProfile | null>(null);
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!author_id) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    publicAuthorService
      .getById(author_id)
      .then((p) => {
        if (!cancelled) setProfile(p);
      })
      .catch(() => {
        if (!cancelled) {
          setProfile(null);
          setError("This publisher profile is not available. The user may not have opted into public publishing.");
        }
      });
    knowledgebaseService
      .getPublicKnowledgebases()
      .then((all) => {
        if (!cancelled) {
          setKbs(all.filter((kb) => String(kb.owner_id) === author_id));
        }
      })
      .catch(() => {
        if (!cancelled) setKbs([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [author_id]);

  if (!author_id) {
    return (
      <div className="min-h-screen bg-background p-6">
        <p className="text-sm text-muted-foreground">Invalid profile.</p>
        <Link to="/" className="text-sm text-primary mt-2 inline-block">
          Back to home
        </Link>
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

  if (error || !profile) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b border-border">
          <div className="max-w-4xl mx-auto flex items-center justify-between h-14 px-4">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            <Link to="/" className="text-sm font-medium text-foreground">
              {PLATFORM_NAME}
            </Link>
          </div>
        </header>
        <main className="max-w-4xl mx-auto px-4 py-10">
          <p className="text-sm text-muted-foreground">{error ?? "Not found."}</p>
          <Link to="/" className="text-sm text-primary mt-4 inline-block">
            Back to home
          </Link>
        </main>
      </div>
    );
  }

  const s = profile.stats;
  const initials = profile.name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const openConsultPrompt = () => {
    window.alert(
      "You can consult the publishers in-person if their work available on the platform isn't enough to get your answers. The feature is coming soon...",
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="max-w-4xl mx-auto flex items-center justify-between h-14 px-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <Link to="/" className="text-sm font-medium text-foreground">
            {PLATFORM_NAME}
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
          <div className="h-24 bg-muted/80" />
          <div className="p-6 -mt-12 flex flex-col sm:flex-row gap-4 items-start">
            <div className="h-20 w-20 rounded-full border-4 border-background bg-primary/15 flex items-center justify-center text-xl font-medium text-foreground shrink-0 overflow-hidden">
              {resolveMediaUrl(profile.avatar_url) ? (
                <img src={resolveMediaUrl(profile.avatar_url)} alt="" className="h-full w-full object-cover" />
              ) : (
                initials
              )}
            </div>
            <div className="min-w-0 flex-1 pt-2">
              <h1 className="text-xl font-medium text-foreground truncate">{profile.name}</h1>
              <AuthorReputationSubline score={profile.reputation_score} className="mt-2" />
              <p className="text-sm text-muted-foreground mt-2 line-clamp-3">
                {profile.bio?.trim() || `Publisher on ${PLATFORM_NAME}`}
              </p>
              {profile.location?.trim() ? (
                <p className="text-xs text-muted-foreground mt-2">{profile.location}</p>
              ) : null}
              <p className="text-xs text-muted-foreground mt-2">Public publisher profile</p>
              <div className="mt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-2 border-blue-400/45 bg-blue-500/10 text-blue-700 hover:bg-blue-500/15 hover:text-blue-800 dark:border-emerald-400/45 dark:bg-emerald-500/12 dark:text-emerald-300 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-200"
                  onClick={openConsultPrompt}
                >
                  <MessageCircleMore className="h-4 w-4" />
                  Consult
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-3">
          <div className="rounded-xl border border-border bg-card p-4 text-center shadow-sm">
            <div className="flex justify-center text-primary">
              <Shield className="h-5 w-5" />
            </div>
            <p className="text-2xl font-medium mt-2 text-foreground tabular-nums">{profile.reputation_score}</p>
            <p className="text-xs text-muted-foreground">Trust score</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 text-center shadow-sm">
            <div className="flex justify-center text-primary">
              <Users className="h-5 w-5" />
            </div>
            <p className="text-2xl font-medium mt-2 text-foreground tabular-nums">{s.subscribers ?? 0}</p>
            <p className="text-xs text-muted-foreground">Subscribers</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 text-center shadow-sm">
            <div className="flex justify-center text-primary">
              <Database className="h-5 w-5" />
            </div>
            <p className="text-2xl font-medium mt-2 text-foreground tabular-nums">
              {profile.created_at ? profile.created_at.slice(0, 10) : "—"}
            </p>
            <p className="text-xs text-muted-foreground">Joined</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="rounded-xl border border-border bg-card p-4 text-center shadow-sm">
            <div className="flex justify-center text-primary">
              <Database className="h-5 w-5" />
            </div>
            <p className="text-2xl font-medium mt-2 text-foreground tabular-nums">{s.knowledgebases}</p>
            <p className="text-xs text-muted-foreground">Desks</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 text-center shadow-sm">
            <div className="flex justify-center text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <p className="text-2xl font-medium mt-2 text-foreground tabular-nums">{s.documents}</p>
            <p className="text-xs text-muted-foreground">Documents</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 text-center shadow-sm">
            <div className="flex justify-center text-primary">
              <Zap className="h-5 w-5" />
            </div>
            <p className="text-2xl font-medium mt-2 text-foreground tabular-nums">{s.queries}</p>
            <p className="text-xs text-muted-foreground">Queries</p>
          </div>
        </div>

        <div>
          <h2 className="text-lg font-medium text-foreground mb-4">Desks</h2>
          {kbs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No public desks listed yet.</p>
          ) : (
            <div className="space-y-3">
              {kbs.map((kb) => {
                const docs = Number(kb.doc_count ?? 0);
                const trust = Number(kb.trust_score ?? 0);
                const coverUrl = resolveMediaUrl(kb.thumbnail_url);
                const ownerAvatar = resolveMediaUrl(kb.owner_avatar_url);
                return (
                <button
                  key={kb.kb_id}
                  type="button"
                  onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                  className="w-full rounded-xl border border-border bg-card p-4 sm:p-5 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors"
                >
                  <div className="flex gap-4 items-start">
                    <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-lg border border-border bg-muted/30 overflow-hidden shadow-sm shrink-0">
                      {coverUrl ? (
                        <img src={coverUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-muted-foreground text-xs font-medium">
                          Desk
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Knowledge desk</p>
                          <p className="font-medium text-foreground text-[15px]">{kb.name}</p>
                        </div>
                        <span className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground">{kb.domain || "General"}</span>
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed border-l-2 border-primary/25 pl-2">
                        {kb.description || "No description provided yet."}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <div className="h-6 w-6 rounded-full border border-border/70 bg-card ring-1 ring-background overflow-hidden">
                          {ownerAvatar ? (
                            <img src={ownerAvatar} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-[10px] font-medium">
                              {initials.slice(0, 1)}
                            </div>
                          )}
                        </div>
                        <span className="line-clamp-1">{kb.owner_name || profile.name}</span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><FileText className="h-3.5 w-3.5" /> {docs} docs</span>
                        <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Trust {trust}/100</span>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-primary shrink-0 self-center">View</span>
                  </div>
                </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-border">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
            Back to home
          </Link>
        </div>
      </main>
    </div>
  );
}
