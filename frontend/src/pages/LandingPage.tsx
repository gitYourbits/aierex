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
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";
import { AmbientLandingBackground } from "@/components/landing/AmbientLandingBackground";
import { HeroHeadingBlob } from "@/components/landing/HeroHeadingBlob";
import { HeroTypewriter } from "@/components/landing/HeroTypewriter";
import { resolveMediaUrl } from "@/utils/mediaUrl";

type PublicLandingData = {
  hot_kbs?: Array<{
    kb_id: string;
    name: string;
    description?: string;
    domain?: string;
    query_count?: number;
    doc_count?: number;
    tags?: string[];
    thumbnail_url?: string;
  }>;
  hot_authors?: Array<{
    author_id: string;
    name: string;
    trust_score?: number;
    trust_tier?: "verified" | "trusted" | "provisional" | "contested";
    avatar_url?: string;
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
      setContactMessage({ type: "error", text: "Something went wrong. You can email us at founders@xpert.app for now." });
    }
    setContactLoading(false);
  };

  const hasSeeded = landing.hot_kbs?.some((kb) => kb.tags?.includes("seeded"));

  if (isAuthenticated) {
    return null;
  }

  const landingCard =
    "rounded-lg border border-border/80 bg-card/95 backdrop-blur-sm shadow-sm transition-[border-color,box-shadow,transform] duration-300 hover:border-info/42 dark:hover:border-success/45 hover:shadow-[0_0_0_1px_hsl(var(--info)/0.18),0_12px_40px_-16px_hsl(var(--info)/0.22)] dark:hover:shadow-[0_0_0_1px_hsl(var(--success)/0.2),0_16px_48px_-14px_hsl(var(--success)/0.3)] motion-safe:hover:-translate-y-0.5";

  return (
    <div className="theme-blend-page landing-page-root relative min-h-screen bg-background text-foreground">
      <AmbientLandingBackground isDark={theme === "dark"} />
      <div className="relative z-10">
      <header className="sticky top-0 z-20 border-b border-border/50 dark:border-border/45 bg-background/52 dark:bg-background/48 backdrop-blur-xl supports-[backdrop-filter]:bg-background/46 supports-[backdrop-filter]:dark:bg-background/42">
        <div className="max-w-6xl mx-auto flex items-center justify-between h-14 px-4">
          <div className="flex items-center gap-2 text-[13px] font-medium tracking-[-0.02em] text-foreground">
            <BookOpen className="h-[17px] w-[17px] opacity-90" aria-hidden /> Xpert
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
      <section className="max-w-4xl mx-auto text-center py-16 md:py-24 px-4 motion-safe:animate-fade-in">
        <div className="relative mx-auto max-w-3xl">
          <HeroHeadingBlob />
          <div className="relative z-10 mb-5 flex justify-center">
            <HeroTypewriter />
          </div>
          <p className="relative z-10 text-[14px] leading-[1.55] tracking-[-0.011em] text-muted-foreground mb-10 max-w-xl mx-auto">
            Xpert connects you with expert-authored knowledge, AI-powered querying, and community-validated insights.
          </p>
          <div className="relative z-10 flex gap-3 justify-center flex-wrap">
            <Link to="/signup"><Button size="lg" className="h-10 px-5 text-[13px] font-medium">Get Started <ArrowRight className="ml-2 h-4 w-4" /></Button></Link>
            <Link to="/login"><Button variant="outline" size="lg" className="h-10 px-5 text-[13px] font-medium">Log In</Button></Link>
            <Button variant="outline" size="lg" className="h-10 px-5 text-[13px] font-medium" onClick={() => document.getElementById("explore-categories")?.scrollIntoView({ behavior: "smooth" })}>
              Explore
            </Button>
          </div>
        </div>
      </section>

      {/* Public guide assistant */}
      <section className="max-w-2xl mx-auto px-4 pb-12">
        <div className={`${landingCard} p-6`}>
          <h2 className="text-[11px] font-medium mb-3 text-muted-foreground uppercase tracking-[0.14em]">Ask the Public Guide</h2>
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
            <Button onClick={handleGuide} disabled={guideLoading} size="icon" className="bg-info text-info-foreground hover:bg-info/90 dark:bg-success dark:text-success-foreground dark:hover:bg-success/90"><Send className="h-4 w-4" /></Button>
          </div>
          <p className="mt-2.5 text-[11px] sm:text-xs text-muted-foreground/70 leading-snug">
            Please state your <span className="text-muted-foreground/85 font-medium">complete question in one message</span>
            —this particular guide does not remember earlier turns, so follow-ups need full context each time.
          </p>
          {guideAnswer && (
            <div className="mt-4 p-4 rounded-md bg-secondary/40 border border-border/50">
              <AssistantMarkdown content={guideAnswer} className="text-[13px] leading-relaxed" />
            </div>
          )}
        </div>
      </section>

      {/* Trending discussion / topic cards (experience-style; no thread_id from API yet) */}
      {landing.discussion_topics && landing.discussion_topics.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <h2 className="text-[13px] font-medium mb-1 text-foreground tracking-tight">Trending Topics</h2>
          <p className="text-[12px] text-muted-foreground mb-4">What readers are engaging with right now.</p>
          <div className="space-y-3">
            {landing.discussion_topics.slice(0, 4).map((t) => (
              <button
                key={t.topic}
                type="button"
                onClick={() => navigate(`/login?from=${encodeURIComponent(`/community?topic=${encodeURIComponent(t.topic)}`)}`)}
                className={`w-full ${landingCard} p-4 text-left flex gap-4`}
              >
                <div className="flex flex-col items-center justify-center w-12 shrink-0 text-muted-foreground">
                  <ChevronUp className="h-4 w-4" />
                  <span className="text-lg font-medium text-foreground">{t.score ?? 0}</span>
                  <ChevronDown className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-foreground tracking-tight">{t.topic}</p>
                  <p className="text-[12px] text-muted-foreground mt-1 leading-snug">Discuss this topic in the community.</p>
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
          <div className="flex items-center gap-2 p-3 rounded-md border border-dashed border-border/80 text-[12px] text-muted-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Some content below is seeded demo data for demonstration purposes.
          </div>
        </div>
      )}

      {/* Explore broader categories */}
      {landing.discussion_topics && landing.discussion_topics.length > 0 && (
        <section id="explore-categories" className="max-w-4xl mx-auto px-4 pb-12 text-center">
          <h2 className="text-[13px] font-medium mb-2 text-foreground tracking-tight">Explore Categories</h2>
          <p className="text-[12px] text-muted-foreground mb-4 max-w-md mx-auto leading-relaxed">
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
        <h2 className="text-[13px] font-medium mb-2 text-center text-foreground tracking-tight">How Xpert works</h2>
        <p className="text-[12px] text-muted-foreground text-center mb-8 max-w-lg mx-auto">Three steps from discovery to evidence-backed answers.</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-[13px]">
          <div className={`${landingCard} p-5 text-center space-y-3`}>
            <div className="mx-auto h-9 w-9 rounded-md bg-primary/10 flex items-center justify-center text-primary text-sm font-medium tabular-nums">
              1
            </div>
            <p className="text-[14px] font-medium text-foreground tracking-tight">Browse Experiences</p>
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              Explore real knowledgebases from authors who have shipped systems, policies, and workflows in the real world.
            </p>
          </div>
          <div className={`${landingCard} p-5 text-center space-y-3`}>
            <div className="mx-auto h-9 w-9 rounded-md bg-primary/10 flex items-center justify-center text-primary text-sm font-medium tabular-nums">
              2
            </div>
            <p className="text-[14px] font-medium text-foreground tracking-tight">Ask Grounded Questions</p>
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              Query with AI that answers based on those knowledgebases, not generic internet text. Choose scope and depth.
            </p>
          </div>
          <div className={`${landingCard} p-5 text-center space-y-3`}>
            <div className="mx-auto h-9 w-9 rounded-md bg-primary/10 flex items-center justify-center text-primary text-sm font-medium tabular-nums">
              3
            </div>
            <p className="text-[14px] font-medium text-foreground tracking-tight">Trust the Source</p>
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              Every answer is backed by documents, author reputation, and community validation so you can see why it’s trustworthy.
            </p>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="max-w-5xl mx-auto px-4 pb-12">
        <h2 className="text-[13px] font-medium mb-6 text-center text-foreground tracking-tight">What People Say</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-[13px]">
          <div className={`${landingCard} p-5 space-y-3`}>
            <p className="text-warning text-[11px] tracking-wide">★★★★★</p>
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              “Finally a platform where I can trust the information. The grounded AI chat is a game-changer for research.”
            </p>
            <div className="text-[11px]">
              <p className="font-medium text-foreground tracking-tight">Alex K.</p>
              <p className="text-muted-foreground">Product Manager</p>
            </div>
          </div>
          <div className={`${landingCard} p-5 space-y-3`}>
            <p className="text-warning text-[11px] tracking-wide">★★★★★</p>
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              “Xpert made it easy to audit complex decisions and see exactly which documents backed each answer.”
            </p>
            <div className="text-[11px]">
              <p className="font-medium text-foreground tracking-tight">Maria L.</p>
              <p className="text-muted-foreground">Software Engineer</p>
            </div>
          </div>
          <div className={`${landingCard} p-5 space-y-3`}>
            <p className="text-warning text-[11px] tracking-wide">★★★★★</p>
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              “The trust and reputation system means good work actually bubbles up instead of getting lost in noise.”
            </p>
            <div className="text-[11px]">
              <p className="font-medium text-foreground tracking-tight">David R.</p>
              <p className="text-muted-foreground">Research Lead</p>
            </div>
          </div>
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="max-w-2xl mx-auto px-4 pb-12">
        <div className={`${landingCard} p-6`}>
          <h2 className="text-[15px] font-medium mb-1 flex items-center gap-2 text-foreground tracking-tight">
            <Mail className="h-[18px] w-[18px] text-muted-foreground" />
            Contact us
          </h2>
          <p className="text-[12px] text-muted-foreground mb-4 leading-relaxed">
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
        <h2 className="text-[13px] font-medium mb-6 text-center text-foreground tracking-tight">FAQ</h2>
        <div className="space-y-3 text-[13px]">
          <details className={`${landingCard} px-4 py-3`}>
            <summary className="cursor-pointer text-[14px] font-medium text-foreground tracking-tight">What is Xpert?</summary>
            <p className="mt-2 text-[12px] text-muted-foreground leading-relaxed">
              Xpert is a platform where authors publish structured knowledgebases and readers query them with AI that is grounded in those sources.
            </p>
          </details>
          <details className={`${landingCard} px-4 py-3`}>
            <summary className="cursor-pointer text-[14px] font-medium text-foreground tracking-tight">How is this different from generic chatbots?</summary>
            <p className="mt-2 text-[12px] text-muted-foreground leading-relaxed">
              Answers are constrained to vetted knowledgebases, with document citations, author reputation, and community validation instead of opaque web scrapes.
            </p>
          </details>
          <details className={`${landingCard} px-4 py-3`}>
            <summary className="cursor-pointer text-[14px] font-medium text-foreground tracking-tight">Who can become an author?</summary>
            <p className="mt-2 text-[12px] text-muted-foreground leading-relaxed">
              Anyone who maintains reliable knowledge for a team, company, or community can opt in as an author and publish knowledgebases on their account.
            </p>
          </details>
        </div>
        <p className="text-[11px] text-muted-foreground text-center mt-4 leading-relaxed">
          Still have questions?{" "}
          <a href="/#contact" className="tb-inline-link text-muted-foreground underline underline-offset-2">
            Contact us
          </a>
          {" "}or email founders@xpert.app.
        </p>
      </section>

      {/* Hot knowledgebases (experience-style cards) */}
      {landing.hot_kbs && landing.hot_kbs.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <h2 className="text-[13px] font-medium mb-1 text-foreground tracking-tight">Trending Knowledgebases</h2>
          <p className="text-[12px] text-muted-foreground mb-4">Popular public knowledgebases you can open without signing in.</p>
          <div className="space-y-3">
            {landing.hot_kbs.map((kb) => (
              <button
                key={kb.kb_id}
                type="button"
                onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                className={`w-full ${landingCard} p-4 text-left flex gap-4 items-stretch`}
              >
                <div className="flex flex-col items-center justify-center w-11 shrink-0 text-muted-foreground">
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span className="text-[15px] font-medium tabular-nums text-foreground">{kb.query_count ?? 0}</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </div>
                <div className="h-14 w-14 shrink-0 rounded-md border border-border/60 bg-muted/25 overflow-hidden shadow-inner">
                  {resolveMediaUrl(kb.thumbnail_url) ? (
                    <img
                      src={resolveMediaUrl(kb.thumbnail_url)}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-muted-foreground/50">
                      <BookOpen className="h-6 w-6" aria-hidden />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-foreground tracking-tight">{kb.name}</p>
                  {kb.description && <p className="text-[12px] text-muted-foreground mt-1 line-clamp-2 leading-relaxed">{kb.description}</p>}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {(kb.tags ?? []).slice(0, 3).map((tag) => (
                      <span key={tag} className="text-[11px] rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 text-muted-foreground">{tag}</span>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 mt-2 text-[11px] text-muted-foreground">
                    {kb.domain && <span>{kb.domain}</span>}
                    {kb.query_count != null && <span>{kb.query_count} queries</span>}
                    {(kb.doc_count ?? 0) > 0 && <span>{kb.doc_count} docs</span>}
                  </div>
                </div>
                <div className="shrink-0 self-center">
                  <span className="text-[11px] font-medium text-primary">View KB</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Top authors (experience-style; reputation 0–1) */}
      {landing.hot_authors && landing.hot_authors.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <h2 className="text-[13px] font-medium mb-1 text-foreground tracking-tight">Top Authors</h2>
          <p className="text-[12px] text-muted-foreground mb-4">Verified creators behind trending knowledgebases.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {landing.hot_authors.map((a) => (
                <button
                  key={a.author_id}
                  type="button"
                  onClick={() => navigate(`/public/authors/${a.author_id}`)}
                  className={`${landingCard} p-4 text-left flex items-center gap-3`}
                >
                  <div className="h-10 w-10 rounded-full border border-border/60 bg-muted/30 overflow-hidden shrink-0 flex items-center justify-center text-[13px] font-medium text-muted-foreground">
                    {resolveMediaUrl(a.avatar_url) ? (
                      <img src={resolveMediaUrl(a.avatar_url)} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      a.name?.charAt(0)?.toUpperCase() ?? "A"
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[13px] truncate tracking-tight">{a.name}</p>
                    <AuthorReputationSubline score={a.trust_score ?? 0} className="mt-1" />
                  </div>
                </button>
              ))}
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="border-t border-border/50 dark:border-border/45 bg-background/52 dark:bg-background/48 backdrop-blur-xl supports-[backdrop-filter]:bg-background/46 supports-[backdrop-filter]:dark:bg-background/42">
        <div className="max-w-6xl mx-auto px-4 py-10 grid grid-cols-2 md:grid-cols-4 gap-6 text-[11px] leading-relaxed">
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-foreground tracking-tight">Xpert</p>
            <p className="text-[11px] text-muted-foreground">
              Trusted knowledge execution for authors, readers, and evidence-first collaboration.
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-foreground tracking-wide uppercase text-muted-foreground">Product</p>
            <Link to="/" className="tb-inline-link text-muted-foreground">Home</Link>
            <Link to="/explore/authors" className="tb-inline-link text-muted-foreground">Explore authors</Link>
            <Link to="/#explore-categories" className="tb-inline-link text-muted-foreground">Categories</Link>
            <Link to="/#how-it-works" className="tb-inline-link text-muted-foreground">How it works</Link>
            <Link to="/#faq" className="tb-inline-link text-muted-foreground">FAQ</Link>
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-foreground tracking-wide uppercase text-muted-foreground">For Readers</p>
            <Link to="/signup" className="tb-inline-link text-muted-foreground">Get started</Link>
            <Link to="/login" className="tb-inline-link text-muted-foreground">Log in</Link>
            <Link to="/explore/authors" className="tb-inline-link text-muted-foreground">Explore authors</Link>
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-foreground tracking-wide uppercase text-muted-foreground">For Authors</p>
            <Link to="/signup" className="tb-inline-link text-muted-foreground">Become an author</Link>
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-foreground tracking-wide uppercase text-muted-foreground">Company</p>
            <Link to="/#contact" className="tb-inline-link text-muted-foreground">Contact</Link>
            <a href="mailto:founders@xpert.app" className="tb-inline-link text-muted-foreground">Email us</a>
          </div>
        </div>
      </footer>
      </div>
    </div>
  );
}
