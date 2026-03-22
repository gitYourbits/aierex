import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { BookOpen, ArrowRight, Send, AlertTriangle, Moon, Sun, ChevronUp, ChevronDown, MessageSquare, Mail } from "lucide-react";
import { authService } from "@/services/authService";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { queryService } from "@/services/queryService";
import { contactService } from "@/services/contactService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/lib/theme";
import type { PublicAuthorCard } from "@/types";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";

type PublicLandingData = {
  hot_kbs?: Array<{
    kb_id: string;
    name: string;
    description?: string;
    domain?: string;
    query_count?: number;
    doc_count?: number;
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
  const [discoverAuthors, setDiscoverAuthors] = useState<PublicAuthorCard[]>([]);
  const [guideQuery, setGuideQuery] = useState("");
  const [guideAnswer, setGuideAnswer] = useState("");
  const [guideLoading, setGuideLoading] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactSubject, setContactSubject] = useState("");
  const [contactContent, setContactContent] = useState("");
  const [contactLoading, setContactLoading] = useState(false);
  const [contactMessage, setContactMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const isAuthenticated = authService.isAuthenticated();
  if (authService.isAuthenticated()) {
    const user = authService.getCurrentUser();
    return <Navigate to="/home" replace />;
  }

  useEffect(() => {
    if (isAuthenticated) {
      const user = authService.getCurrentUser();
      navigate("/home", { replace: true });
      return;
    }
    knowledgebaseService.getPublicLanding().then(setLanding).catch(() => {});
    knowledgebaseService.getPublicAuthors().then(setDiscoverAuthors).catch(() => []);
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

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim() || !contactSubject.trim() || !contactContent.trim()) {
      setContactMessage({ type: "error", text: "Please fill in all fields." });
      return;
    }
    setContactLoading(true);
    setContactMessage(null);
    try {
      await contactService.submit({
        name: contactName.trim(),
        email: contactEmail.trim(),
        subject: contactSubject.trim(),
        content: contactContent.trim(),
      });
      setContactMessage({ type: "success", text: "Thanks! We'll get back to you soon." });
      setContactName("");
      setContactEmail("");
      setContactSubject("");
      setContactContent("");
    } catch {
      setContactMessage({ type: "error", text: "Something went wrong. You can email us at founders@expertease.app for now." });
    }
    setContactLoading(false);
  };

  const hasSeeded = landing.hot_kbs?.some((kb) => kb.tags?.includes("seeded"));

  if (isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="max-w-6xl mx-auto flex items-center justify-between h-14 px-4">
          <div className="flex items-center gap-2 font-semibold text-lg text-foreground">
            <BookOpen className="h-5 w-5" /> ExpertEase
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Link to="/login"><Button variant="ghost" size="sm">Log in</Button></Link>
            <Link to="/signup"><Button size="sm">Sign up</Button></Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-4xl mx-auto text-center py-20 px-4">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4 text-foreground">
          Trusted Knowledge,<br />Verified by Experts
        </h1>
        <p className="text-lg text-muted-foreground mb-8 max-w-2xl mx-auto">
          ExpertEase connects you with expert-authored knowledge, AI-powered querying, and community-validated insights.
        </p>
        <div className="flex gap-3 justify-center flex-wrap">
          <Link to="/signup"><Button size="lg">Get Started <ArrowRight className="ml-2 h-4 w-4" /></Button></Link>
          <Link to="/login"><Button variant="outline" size="lg">Log In</Button></Link>
          <Button variant="outline" size="lg" onClick={() => document.getElementById("explore-categories")?.scrollIntoView({ behavior: "smooth" })}>
            Explore
          </Button>
        </div>
      </section>

      {/* Public guide assistant */}
      <section className="max-w-2xl mx-auto px-4 pb-12">
        <div className="rounded-xl border bg-card p-6 shadow-sm">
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
          {guideAnswer && (
            <div className="mt-4 p-4 rounded-lg bg-secondary/50 border border-border/60">
              <AssistantMarkdown content={guideAnswer} className="text-sm" />
            </div>
          )}
        </div>
      </section>

      {/* Trending discussion / topic cards (experience-style; no thread_id from API yet) */}
      {landing.discussion_topics && landing.discussion_topics.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <h2 className="text-lg font-semibold mb-4 text-foreground">Trending Topics</h2>
          <div className="space-y-3">
            {landing.discussion_topics.slice(0, 4).map((t) => (
              <button
                key={t.topic}
                type="button"
                onClick={() => navigate(`/login?from=${encodeURIComponent(`/community?topic=${encodeURIComponent(t.topic)}`)}`)}
                className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4"
              >
                <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
                  <ChevronUp className="h-4 w-4" />
                  <span className="text-lg font-semibold text-foreground">{t.score ?? 0}</span>
                  <ChevronDown className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{t.topic}</p>
                  <p className="text-sm text-muted-foreground mt-0.5">Discuss this topic in the community.</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <span className="text-xs rounded-full border bg-muted px-2.5 py-0.5 text-muted-foreground">{t.topic}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><MessageSquare className="h-3 w-3" /> Join discussion</span>
                  </div>
                </div>
                <div className="shrink-0 text-xs text-muted-foreground">Score: {t.score ?? 0}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {hasSeeded && (
        <div className="max-w-6xl mx-auto px-4 pb-6">
          <div className="flex items-center gap-2 p-3 rounded-lg border border-dashed text-sm text-muted-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Some content below is seeded demo data for demonstration purposes.
          </div>
        </div>
      )}

      {/* Explore broader categories */}
      {landing.discussion_topics && landing.discussion_topics.length > 0 && (
        <section id="explore-categories" className="max-w-4xl mx-auto px-4 pb-12 text-center">
          <h2 className="text-lg font-semibold mb-3 text-foreground">Explore Categories</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Browse discussions and knowledgebases organized by the themes people care about most.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {landing.discussion_topics.map((t) => (
              <button
                key={t.topic}
                type="button"
                onClick={() => navigate(`/login?from=${encodeURIComponent(`/community?topic=${encodeURIComponent(t.topic)}`)}`)}
                className="text-xs rounded-full border bg-muted px-3 py-1 text-muted-foreground hover:bg-primary/10 hover:text-foreground hover:border-primary/30 transition-colors"
              >
                {t.topic}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* How it works */}
      <section id="how-it-works" className="max-w-5xl mx-auto px-4 pb-12">
        <h2 className="text-lg font-semibold mb-6 text-center text-foreground">How Expertease Works</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="rounded-xl border bg-card p-5 text-center space-y-2">
            <div className="mx-auto h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary text-lg">
              1
            </div>
            <p className="font-medium text-foreground">Browse Experiences</p>
            <p className="text-muted-foreground">
              Explore real knowledgebases from authors who have shipped systems, policies, and workflows in the real world.
            </p>
          </div>
          <div className="rounded-xl border bg-card p-5 text-center space-y-2">
            <div className="mx-auto h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary text-lg">
              2
            </div>
            <p className="font-medium text-foreground">Ask Grounded Questions</p>
            <p className="text-muted-foreground">
              Query with AI that answers based on those knowledgebases, not generic internet text. Choose scope and depth.
            </p>
          </div>
          <div className="rounded-xl border bg-card p-5 text-center space-y-2">
            <div className="mx-auto h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary text-lg">
              3
            </div>
            <p className="font-medium text-foreground">Trust the Source</p>
            <p className="text-muted-foreground">
              Every answer is backed by documents, author reputation, and community validation so you can see why it’s trustworthy.
            </p>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="max-w-5xl mx-auto px-4 pb-12">
        <h2 className="text-lg font-semibold mb-6 text-center text-foreground">What People Say</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <p className="text-warning text-xs">★★★★★</p>
            <p className="text-muted-foreground">
              “Finally a platform where I can trust the information. The grounded AI chat is a game-changer for research.”
            </p>
            <div className="text-xs">
              <p className="font-medium text-foreground">Alex K.</p>
              <p className="text-muted-foreground">Product Manager</p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <p className="text-warning text-xs">★★★★★</p>
            <p className="text-muted-foreground">
              “Expertease made it easy to audit complex decisions and see exactly which documents backed each answer.”
            </p>
            <div className="text-xs">
              <p className="font-medium text-foreground">Maria L.</p>
              <p className="text-muted-foreground">Software Engineer</p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <p className="text-warning text-xs">★★★★★</p>
            <p className="text-muted-foreground">
              “The trust and reputation system means good work actually bubbles up instead of getting lost in noise.”
            </p>
            <div className="text-xs">
              <p className="font-medium text-foreground">David R.</p>
              <p className="text-muted-foreground">Research Lead</p>
            </div>
          </div>
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="max-w-2xl mx-auto px-4 pb-12">
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <h2 className="text-lg font-semibold mb-1 flex items-center gap-2 text-foreground">
            <Mail className="h-5 w-5 text-muted-foreground" />
            Contact us
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Have a question or feedback? Send us a message and we&apos;ll get back to you.
          </p>
          <form onSubmit={handleContactSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label htmlFor="contact-name" className="text-sm font-medium text-foreground">Name</label>
                <Input
                  id="contact-name"
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Your name"
                  className="bg-background"
                  disabled={contactLoading}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="contact-email" className="text-sm font-medium text-foreground">Email</label>
                <Input
                  id="contact-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="bg-background"
                  disabled={contactLoading}
                />
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="contact-subject" className="text-sm font-medium text-foreground">Subject</label>
              <Input
                id="contact-subject"
                type="text"
                value={contactSubject}
                onChange={(e) => setContactSubject(e.target.value)}
                placeholder="What is this about?"
                className="bg-background"
                disabled={contactLoading}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="contact-content" className="text-sm font-medium text-foreground">Message</label>
              <textarea
                id="contact-content"
                value={contactContent}
                onChange={(e) => setContactContent(e.target.value)}
                placeholder="Your message..."
                rows={4}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={contactLoading}
              />
            </div>
            {contactMessage && (
              <p className={`text-sm ${contactMessage.type === "success" ? "text-green-600 dark:text-green-400" : "text-destructive"}`}>
                {contactMessage.text}
              </p>
            )}
            <Button type="submit" disabled={contactLoading}>
              {contactLoading ? "Sending..." : "Send message"}
            </Button>
          </form>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-3xl mx-auto px-4 pb-12">
        <h2 className="text-lg font-semibold mb-6 text-center text-foreground">FAQ</h2>
        <div className="space-y-3 text-sm">
          <details className="rounded-lg border bg-card px-4 py-3">
            <summary className="cursor-pointer font-medium text-foreground">What is Expertease?</summary>
            <p className="mt-2 text-muted-foreground">
              Expertease is a platform where authors publish structured knowledgebases and readers query them with AI that is grounded in those sources.
            </p>
          </details>
          <details className="rounded-lg border bg-card px-4 py-3">
            <summary className="cursor-pointer font-medium text-foreground">How is this different from generic chatbots?</summary>
            <p className="mt-2 text-muted-foreground">
              Answers are constrained to vetted knowledgebases, with document citations, author reputation, and community validation instead of opaque web scrapes.
            </p>
          </details>
          <details className="rounded-lg border bg-card px-4 py-3">
            <summary className="cursor-pointer font-medium text-foreground">Who can become an author?</summary>
            <p className="mt-2 text-muted-foreground">
              Anyone who maintains reliable knowledge for a team, company, or community can opt in as an author and publish knowledgebases on their channel.
            </p>
          </details>
        </div>
        <p className="text-xs text-muted-foreground text-center mt-4">
          Still have questions?{" "}
          <a href="/#contact" className="underline underline-offset-2">
            Contact us
          </a>
          {" "}or email founders@expertease.app.
        </p>
      </section>

      {/* Hot knowledgebases (experience-style cards) */}
      {landing.hot_kbs && landing.hot_kbs.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <h2 className="text-lg font-semibold mb-4">Trending Knowledgebases</h2>
          <div className="space-y-3">
            {landing.hot_kbs.map((kb) => (
              <button
                key={kb.kb_id}
                type="button"
                onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4"
              >
                <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
                  <ChevronUp className="h-4 w-4" />
                  <span className="text-lg font-semibold text-foreground">{kb.query_count ?? 0}</span>
                  <ChevronDown className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{kb.name}</p>
                  {kb.description && <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{kb.description}</p>}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {(kb.tags ?? []).slice(0, 3).map((tag) => (
                      <span key={tag} className="text-xs rounded-full border bg-muted px-2.5 py-0.5 text-muted-foreground">{tag}</span>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                    {kb.domain && <span>{kb.domain}</span>}
                    {kb.query_count != null && <span>{kb.query_count} queries</span>}
                    {(kb.doc_count ?? 0) > 0 && <span>{kb.doc_count} docs</span>}
                  </div>
                </div>
                <div className="shrink-0 self-center">
                  <span className="text-xs font-medium text-primary">View KB</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Top authors (experience-style; reputation 0–1) */}
      {landing.hot_authors && landing.hot_authors.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <h2 className="text-lg font-semibold mb-4">Top Authors</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {landing.hot_authors.map((a) => (
                <button
                  key={a.author_id}
                  type="button"
                  onClick={() => navigate(`/public/authors/${a.author_id}`)}
                  className="rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex items-center gap-3"
                >
                  <div className="h-10 w-10 rounded-full bg-foreground/10 flex items-center justify-center text-sm font-medium shrink-0">
                    {a.name?.charAt(0)?.toUpperCase() ?? "A"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm truncate">{a.name}</p>
                    <AuthorReputationSubline score={a.trust_score ?? 0} className="mt-1" />
                  </div>
                </button>
              ))}
          </div>
        </section>
      )}

      {/* Featured author channels (opted-in creators with public KBs) */}
      {discoverAuthors.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <h2 className="text-lg font-semibold mb-4">Featured author channels</h2>
          <div className="space-y-3">
            {discoverAuthors.slice(0, 6).map((a) => (
              <button
                key={a.user_id}
                type="button"
                onClick={() => navigate(`/public/authors/${a.user_id}`)}
                className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex gap-4"
              >
                <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
                  <ChevronUp className="h-4 w-4" />
                  <span className="text-lg font-semibold text-foreground">{a.kb_count ?? 0}</span>
                  <ChevronDown className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{a.name}</p>
                  <AuthorReputationSubline score={a.reputation_score} className="mt-1" />
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                    <span>{a.kb_count ?? 0} public knowledgebases</span>
                  </div>
                </div>
                <div className="shrink-0 self-center">
                  <span className="text-xs font-medium text-primary">View channel</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="border-t bg-background">
        <div className="max-w-6xl mx-auto px-4 py-10 grid grid-cols-2 md:grid-cols-4 gap-6 text-xs">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">Expertease</p>
            <p className="text-xs text-muted-foreground">
              Trusted knowledge execution for authors, readers, and evidence-first collaboration.
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">Product</p>
            <Link to="/" className="block text-muted-foreground hover:text-foreground transition-colors">Home</Link>
            <Link to="/explore/authors" className="block text-muted-foreground hover:text-foreground transition-colors">Explore authors</Link>
            <Link to="/#explore-categories" className="block text-muted-foreground hover:text-foreground transition-colors">Categories</Link>
            <Link to="/#how-it-works" className="block text-muted-foreground hover:text-foreground transition-colors">How it works</Link>
            <Link to="/#faq" className="block text-muted-foreground hover:text-foreground transition-colors">FAQ</Link>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">For Readers</p>
            <Link to="/signup" className="block text-muted-foreground hover:text-foreground transition-colors">Get started</Link>
            <Link to="/login" className="block text-muted-foreground hover:text-foreground transition-colors">Log in</Link>
            <Link to="/explore/authors" className="block text-muted-foreground hover:text-foreground transition-colors">Explore authors</Link>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">For Authors</p>
            <Link to="/signup" className="block text-muted-foreground hover:text-foreground transition-colors">Become an author</Link>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">Company</p>
            <Link to="/#contact" className="block text-muted-foreground hover:text-foreground transition-colors">Contact</Link>
            <a href="mailto:founders@expertease.app" className="block text-muted-foreground hover:text-foreground transition-colors">Email us</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
