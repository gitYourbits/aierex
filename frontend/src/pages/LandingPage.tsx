import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { BookOpen, ArrowRight, Send, AlertTriangle } from "lucide-react";
import { authService } from "@/services/authService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { queryService } from "@/services/queryService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/lib/theme";
import { TrustBadge } from "@/components/shared/TrustBadge";

type PublicLandingData = {
  hot_kbs?: Array<{
    kb_id: string;
    name: string;
    description?: string;
    domain?: string;
    query_count?: number;
    tags?: string[];
  }>;
  hot_authors?: Array<{
    author_id: string;
    name: string;
    trust_score?: number;
    trust_tier?: "verified" | "trusted" | "provisional" | "contested";
  }>;
  discussion_topics?: Array<{
    topic: string;
    score?: number;
  }>;
};

export default function LandingPage() {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [landing, setLanding] = useState<PublicLandingData>({});
  const [guideQuery, setGuideQuery] = useState("");
  const [guideAnswer, setGuideAnswer] = useState("");
  const [guideLoading, setGuideLoading] = useState(false);

  const isAuthenticated = authService.isAuthenticated();
  if (authService.isAuthenticated()) {
    const user = authService.getCurrentUser();
    return <Navigate to={user.role === "author" || user.role === "expert" ? "/author/dashboard" : "/reader/feed"} replace />;
  }

  useEffect(() => {
    if (isAuthenticated) {
      const user = authService.getCurrentUser();
      navigate(user.role === "author" || user.role === "expert" ? "/author/dashboard" : "/reader/feed", { replace: true });
      return;
    }
    knowledgebaseService.getPublicLanding().then(setLanding).catch(() => {});
  }, [isAuthenticated, navigate]);

  const handleGuide = async () => {
    if (!guideQuery.trim()) {
      return;
    }
    setGuideLoading(true);
    try {
      const res = await queryService.askPublicGuide(guideQuery.trim());
      setGuideAnswer(res.answer);
    } catch {
      setGuideAnswer("Sorry, I couldn't process that right now.");
    }
    setGuideLoading(false);
  };

  const hasSeeded = landing.hot_kbs?.some((kb) => kb.tags?.includes("seeded"));

  if (isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="max-w-6xl mx-auto flex items-center justify-between h-14 px-4">
          <div className="flex items-center gap-2 font-semibold text-lg">
            <BookOpen className="h-5 w-5" /> ExpertEase
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? "Light" : "Dark"}
            </Button>
            <Link to="/login"><Button variant="ghost" size="sm">Log in</Button></Link>
            <Link to="/signup"><Button size="sm">Sign up</Button></Link>
          </div>
        </div>
      </header>

      <section className="max-w-4xl mx-auto text-center py-20 px-4">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">
          Trusted Knowledge,<br />Verified by Experts
        </h1>
        <p className="text-lg text-muted-foreground mb-8 max-w-2xl mx-auto">
          ExpertEase connects you with expert-authored knowledge, AI-powered querying, and community-validated insights.
        </p>
        <div className="flex gap-3 justify-center flex-wrap">
          <Link to="/signup"><Button size="lg">Get Started <ArrowRight className="ml-2 h-4 w-4" /></Button></Link>
          <Link to="/login"><Button variant="outline" size="lg">Log In</Button></Link>
          <Link to="/explore/tenants"><Button variant="outline" size="lg">Explore Tenants</Button></Link>
        </div>
      </section>

      <section className="max-w-2xl mx-auto px-4 pb-12">
        <div className="border rounded-lg p-6">
          <h2 className="text-sm font-semibold mb-3 text-muted-foreground uppercase tracking-wider">Ask the Public Guide</h2>
          <div className="flex gap-2">
            <Input
              value={guideQuery}
              onChange={(e) => setGuideQuery(e.target.value)}
              placeholder="Ask anything about the platform..."
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void handleGuide();
                }
              }}
            />
            <Button onClick={handleGuide} disabled={guideLoading} size="icon" className="bg-info text-info-foreground hover:bg-info/90"><Send className="h-4 w-4" /></Button>
          </div>
          {guideAnswer && <div className="mt-4 p-3 rounded bg-secondary/50 text-sm whitespace-pre-wrap">{guideAnswer}</div>}
        </div>
      </section>

      {hasSeeded && (
        <div className="max-w-6xl mx-auto px-4 pb-6">
          <div className="flex items-center gap-2 p-3 rounded-lg border border-dashed text-sm text-muted-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Some content below is seeded demo data for demonstration purposes.
          </div>
        </div>
      )}

      {landing.hot_kbs && landing.hot_kbs.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 pb-12">
          <h2 className="text-lg font-semibold mb-4">Hot Knowledgebases</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {landing.hot_kbs.map((kb) => (
              <div key={kb.kb_id} className="border rounded-lg p-4 hover:bg-secondary/30 transition-colors">
                <h3 className="font-medium">{kb.name}</h3>
                {kb.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{kb.description}</p>}
                <div className="flex items-center gap-3 mt-3 text-xs text-muted-foreground">
                  {kb.domain && <span>{kb.domain}</span>}
                  {kb.query_count != null && <span>{kb.query_count} queries</span>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {landing.hot_authors && landing.hot_authors.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 pb-12">
          <h2 className="text-lg font-semibold mb-4">Top Authors</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {landing.hot_authors.map((a) => (
              <div key={a.author_id} className="border rounded-lg p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-foreground/10 flex items-center justify-center text-sm font-medium">
                  {a.name?.charAt(0)?.toUpperCase()}
                </div>
                <div>
                  <p className="font-medium text-sm">{a.name}</p>
                  {a.trust_tier && a.trust_score != null ? <TrustBadge score={a.trust_score} tier={a.trust_tier} /> : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {landing.discussion_topics && landing.discussion_topics.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 pb-20">
          <h2 className="text-lg font-semibold mb-4">Discussion Topics</h2>
          <div className="space-y-2">
            {landing.discussion_topics.map((t) => (
              <div key={t.topic} className="border rounded-lg p-3 flex items-center justify-between">
                <span className="text-sm font-medium">{t.topic}</span>
                <span className="text-xs text-muted-foreground">{t.score != null ? `${t.score}` : "active"}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer className="border-t bg-background">
        <div className="max-w-6xl mx-auto px-4 py-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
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
