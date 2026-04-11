import { Link } from "react-router-dom";
import { PublicMarketingShell } from "@/components/layout/PublicMarketingShell";

/**
 * Long-form product overview and usage guide (public + in-app).
 */
export default function AboutPage() {
  return (
    <PublicMarketingShell>
      <article className="mx-auto max-w-3xl px-4 py-10 pb-16 motion-safe:animate-fade-in">
        <header className="mb-10 border-b border-border/60 pb-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">About Xpert</p>
          <h1 className="mt-2 text-2xl font-medium tracking-tight text-foreground md:text-3xl">
            Evidence-first knowledge, grounded chat, and community you can audit
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Xpert connects readers with author-maintained knowledgebases (KBs), runs queries and chats against real
            documents, and surfaces trust signals so answers are inspectable—not vibes. This page explains what the
            platform is for, how the pieces fit together, and how to get productive on day one.
          </p>
        </header>

        <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:scroll-mt-24 prose-headings:font-medium prose-headings:tracking-tight prose-p:text-muted-foreground prose-p:leading-relaxed prose-li:text-muted-foreground prose-strong:text-foreground">
          <h2 id="mission">What Xpert is</h2>
          <p>
            Xpert is a workspace where <strong>authors</strong> publish structured knowledge (files, metadata, access
            rules) and <strong>readers</strong> explore, subscribe, ask questions, and discuss—all with a bias toward{" "}
            <strong>traceability</strong>: citations to sources, author reputation, and community threads instead of a
            black-box assistant.
          </p>
          <p>
            The product is currently in <strong>beta</strong>: some surfaces may use placeholder or simplified UI while
            the underlying APIs and data paths are live. When in doubt, try the same action in a core flow (sign-in,
            KB browse, upload, chat, query studio, community)—those are wired end-to-end.
          </p>

          <h2 id="audiences">Who it is for</h2>
          <ul>
            <li>
              <strong>Readers &amp; operators</strong> who need defensible answers from a defined corpus (policies,
              playbooks, research packs, internal wikis exported as documents).
            </li>
            <li>
              <strong>Authors &amp; subject-matter experts</strong> who want a durable channel for their knowledge:
              versioned documents, controlled visibility, and signals that reward careful maintenance.
            </li>
            <li>
              <strong>Teams validating decisions</strong> who benefit from discussion threads tied to topics and KBs,
              so rationale survives handoffs.
            </li>
          </ul>

          <h2 id="concepts">Core concepts</h2>
          <h3>Knowledgebases (KBs)</h3>
          <p>
            A KB is a bounded collection of documents and metadata owned by an author (or tenant). Public KBs can be
            opened from the landing and explore surfaces; private KBs require the right account and subscription. The
            query and chat experiences prefer <strong>in-corpus</strong> evidence over generic web text.
          </p>
          <h3>Grounded queries &amp; chats</h3>
          <p>
            <strong>Query Studio</strong> and <strong>Chats</strong> let you steer scope (which KB, how deep to search,
            follow-up turns). Responses should surface citations or references back to uploaded material where the
            pipeline supports it—use those links to audit any answer you rely on.
          </p>
          <h3>Trust &amp; reputation</h3>
          <p>
            Authors accumulate reputation from reader engagement and quality signals. Treat tiers as a compass, not a
            guarantee: always read the cited passage in context.
          </p>
          <h3>Community &amp; threads</h3>
          <p>
            Discussions can be scoped to topics, KBs, or broader discovery feeds. Use threads to capture disagreement,
            corrections, and links to better sources so future readers inherit the debate.
          </p>

          <h2 id="reader-guide">Reader quick start</h2>
          <ol>
            <li>
              <strong>Create an account</strong> or sign in. Your session unlocks subscriptions, saved items, likes,
              notifications, and personalized feeds.
            </li>
            <li>
              <strong>Open the home feed</strong> to scan what is trending across categories you follow. Use{" "}
              <strong>History</strong> when you need to resume reading or querying.
            </li>
            <li>
              <strong>Explore authors</strong> from the header when logged out, or from Browse / Explore when signed in.
              Pick an author to see their public KBs and reputation line.
            </li>
            <li>
              <strong>Open a KB</strong>, skim the document list, then launch a chat or a query from the studio when
              you need a precise answer.
            </li>
            <li>
              <strong>Participate</strong> in discussions where you can add lived experience, cite documents, or ask
              clarifying questions.
            </li>
          </ol>

          <h2 id="author-guide">Author quick start</h2>
          <ol>
            <li>
              <strong>Enable author capabilities</strong> according to your account type, then open{" "}
              <strong>Knowledge bases</strong> from the sidebar.
            </li>
            <li>
              <strong>Create a KB</strong> with a clear title, description, domain tags, and thumbnail—readers use these
              cues to decide relevance in seconds.
            </li>
            <li>
              <strong>Upload documents</strong> in supported formats, keep filenames meaningful, and refresh content when
              policies change. Stale docs erode trust faster than missing features.
            </li>
            <li>
              <strong>Monitor trust and stats</strong> to see which assets drive engagement and where readers struggle.
            </li>
            <li>
              <strong>Use discussions</strong> to publish corrections, roadmaps, or clarifications—transparency is part
              of the product promise.
            </li>
          </ol>

          <h2 id="navigation">Where things live in the app</h2>
          <ul>
            <li>
              <strong>Browse</strong>: Home, History, About (this page), Terms, plus category shortcuts on the home feed.
            </li>
            <li>
              <strong>Social</strong>: Threads and Discussions for async conversation.
            </li>
            <li>
              <strong>Personal</strong>: Notifications, subscriptions, likes, saved items, and Chats.
            </li>
            <li>
              <strong>Author Studio</strong> (when eligible): KBs, author discussions, stats, trust and reputation.
            </li>
          </ul>

          <h2 id="public-vs-auth">Signed out vs signed in</h2>
          <p>
            Logged-out visitors can browse marketing pages, explore public authors, and inspect certain KB cards shown on
            the landing page. Authenticated users get feeds, saved state, studio tools, and private KB access according
            to their roles. If a button routes you to sign-in, the platform is asking for identity before persisting
            data or enforcing entitlements.
          </p>

          <h2 id="beta">Beta expectations</h2>
          <p>
            Visual polish may lag behind backend completeness. If a control looks inert but maps to a documented flow,
            try the flow once on sample data; if it still fails, capture the URL, time, and steps—those reports are
            actionable for the team.
          </p>

          <h2 id="support">Help &amp; contact</h2>
          <p>
            For product questions or partnerships, email{" "}
            <a href="mailto:founders@xpert.app" className="text-foreground underline-offset-4 hover:underline">
              founders@xpert.app
            </a>{" "}
            or use the contact form on the{" "}
            <Link to="/" className="text-foreground underline-offset-4 hover:underline">
              home page
            </Link>
            . Legal placeholders live on the{" "}
            <Link to="/terms" className="text-foreground underline-offset-4 hover:underline">
              Terms
            </Link>{" "}
            page until final counsel-reviewed text ships.
          </p>
        </div>
      </article>
    </PublicMarketingShell>
  );
}
