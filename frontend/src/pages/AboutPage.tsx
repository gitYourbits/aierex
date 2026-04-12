import { Link } from "react-router-dom";
import { PublicMarketingShell } from "@/components/layout/PublicMarketingShell";
import { PLATFORM_NAME, ASSISTANT_NAME } from "@/constants/branding";

/**
 * Long-form product overview (public + in-app). Nomenclature: desks, publishers, sites;
 * routes and APIs keep legacy paths (`/knowledgebases`, `author`, etc.).
 */
export default function AboutPage() {
  return (
    <PublicMarketingShell>
      <article className="mx-auto max-w-3xl px-4 py-10 pb-16 motion-safe:animate-fade-in">
        <header className="mb-10 border-b border-border/60 pb-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">About {PLATFORM_NAME}</p>
          <h1 className="mt-2 text-2xl font-medium tracking-tight text-foreground md:text-3xl">
            The AI information browser for knowledge, experience, and insight
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            {PLATFORM_NAME} is a new-era way to browse what matters: structured{" "}
            <strong>knowledge</strong>, lived <strong>experience</strong>, and vetted{" "}
            <strong>information</strong> from publishers worldwide—not random web pages. In-app AI assistants keep the{" "}
            <strong>{ASSISTANT_NAME}</strong> name you already see in discussions and help surfaces. This page explains
            concepts, what is live today, and what is on the roadmap.
          </p>
        </header>

        <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:scroll-mt-24 prose-headings:font-medium prose-headings:tracking-tight prose-p:text-muted-foreground prose-p:leading-relaxed prose-li:text-muted-foreground prose-strong:text-foreground">
          <h2 id="mission">What {PLATFORM_NAME} is</h2>
          <p>
            {PLATFORM_NAME} is positioned as the <strong>world&apos;s first AI information browser</strong>: a place to
            explore <strong>desks</strong> (curated bodies of content), subscribe to publishers you trust, run grounded AI
            Q&amp;A on real documents, and participate in <strong>community discussions</strong>—with transparency and
            traceability, not opaque generic chat.
          </p>
          <p>
            Unlike traditional browsers optimized for any URL, {PLATFORM_NAME} is tailored for{" "}
            <strong>browsing knowledge, experiences, and information</strong> that people stand behind. When your
            expertise helps someone else&apos;s learning, the product&apos;s <strong>revenue model</strong> (details
            published separately) is designed so value can flow back to publishers—without always selling time by the
            hour.
          </p>
          <p>
            The product is in <strong>beta</strong>: some UI may be simplified while core flows (sign-in, desks, upload,
            chat, query, community) run against live APIs.
          </p>

          <h2 id="desks">Desks (three types)</h2>
          <p>
            In the product vocabulary, <strong>knowledgebases</strong> are referred to as <strong>desks</strong>. There
            are three desk <strong>types</strong>:
          </p>
          <ul>
            <li>
              <strong>Knowledge desks</strong> — the same structured, document-backed collections you create and query
              today (files, metadata, access rules). Upcoming <strong>training infrastructure</strong> will let
              publishers tune how AI reflects their insights, tone, and identity on top of those desks.
            </li>
            <li>
              <strong>Experience desks</strong> — the same <strong>thread</strong>-based discussions you use under Social
              (async conversation, linked context). Logical behavior is unchanged; the label reflects &quot;experience&quot;
              as a first-class desk type.
            </li>
            <li>
              <strong>Information desks</strong> — a <strong>tag</strong> for desks (often knowledge desks) that are
              offered <strong>free to access</strong> under the revenue model for trial and discovery. Initial
              information desks may be populated by the team so visitors can try {PLATFORM_NAME} without a paywall;
              they are intended as broadly useful public information, not tied to a single publisher&apos;s paid
              offering.
            </li>
          </ul>

          <h2 id="publishers">Publishers and sites</h2>
          <p>
            <strong>Authors</strong> are called <strong>publishers</strong> in product copy. A publisher&apos;s{" "}
            <strong>channel</strong> is called a <strong>site</strong> (your space for desks, visibility, and
            subscriptions). Backend fields may still use names like <code className="text-foreground">author</code> or{" "}
            <code className="text-foreground">tenant</code>; the UI uses publisher/site language.
          </p>

          <h2 id="consultancy">Consultancy (roadmap)</h2>
          <p>
            Full <strong>consultancy workflows</strong> (e.g. booking paid sessions, video calls, or structured
            engagements beyond async desks and discussions) are <strong>not yet built in the app</strong>. The direction is
            a <strong>smart consultancy ecosystem</strong>: subscribers get value from desks and AI first; live
            consultation becomes the exception when depth is truly needed—saving time for experts and seekers. When shipped,
            expect controls aligned with the revenue model and publisher tools.
          </p>

          <h2 id="training">Desk training (near-term roadmap)</h2>
          <p>
            For <strong>knowledge desks</strong> specifically, planned <strong>training infrastructure</strong> will
            allow publishers to: refine how retrieval and answers reflect their material; inject{" "}
            <strong>personal expertise and insights</strong>; customize assistant behavior; and present a consistent{" "}
            <strong>identity</strong> to readers—within safety and policy limits. Until that ships, desks behave as they do
            today.
          </p>

          <h2 id="use-cases">Example use cases</h2>
          <ul>
            <li>
              <strong>Certification prep (e.g. OSCP):</strong> a senior publisher can share materials via knowledge desks
              and engage the community so aspirants learn collectively—grounded in uploaded sources, not forum noise
              alone.
            </li>
            <li>
              <strong>Teaching:</strong> educators can maintain knowledge desks so students study from structured content
              and AI grounded in it, reducing repetitive explanations.
            </li>
            <li>
              <strong>Professional identity:</strong> reputation and activity on {PLATFORM_NAME} compound over time—aiming
              for a <strong>credible, evidence-linked profile</strong> beyond a static résumé (complementary to networks
              like LinkedIn, not a drop-in replacement).
            </li>
          </ul>

          <h2 id="private-desks">Private desks &amp; personal AI (future)</h2>
          <p>
            A future offering will let users create <strong>private knowledgebases</strong> to organize personal
            documents, use the same advanced retrieval stack, and get an <strong>all-in-one AI advisor / personal
            assistant</strong> over their own corpus. Not available in the current beta scope.
          </p>

          <h2 id="enterprise">Enterprise APIs &amp; SDK (future)</h2>
          <p>
            The platform&apos;s APIs are intended to support <strong>enterprise integrations</strong> later via a planned{" "}
            <strong>SDK</strong> (language clients, stable auth, and scoped access). Today, APIs power the web app; formal
            enterprise packaging, SLAs, and docs will ship alongside that program.
          </p>

          <h2 id="community">Community and assistants</h2>
          <p>
            <strong>Discussions</strong> and thread-based workflows remain the validated community layer. In-thread and
            platform help continue to use the <strong>{ASSISTANT_NAME}</strong> assistant branding you see in the product.
          </p>

          <h2 id="reader-guide">Quick start (readers)</h2>
          <ol>
            <li>
              <strong>Sign in</strong> for feeds, subscriptions, saved items, and personalized surfaces.
            </li>
            <li>
              Use <strong>Home</strong> and <strong>History</strong> to discover and resume.
            </li>
            <li>
              Open <strong>desks</strong> (<code className="text-foreground">/knowledgebases</code>), then chat or query
              with scope grounded in documents.
            </li>
            <li>
              Join <strong>Experience desks</strong> (threads) and <strong>Discussions</strong> where your context helps
              others.
            </li>
          </ol>

          <h2 id="publisher-guide">Quick start (publishers)</h2>
          <ol>
            <li>
              Opt in to publishing in <strong>Settings</strong>, then use <strong>Publisher Studio</strong> →{" "}
              <strong>Desks</strong>.
            </li>
            <li>
              Create a desk with clear title, description, and tags; upload supported documents.
            </li>
            <li>
              Monitor <strong>trust</strong> and stats; use discussions to clarify and correct transparently.
            </li>
          </ol>

          <h2 id="navigation">Where things live</h2>
          <ul>
            <li>
              <strong>Browse:</strong> Home, History, About, Terms.
            </li>
            <li>
              <strong>Social:</strong> Experience desks (threads), Discussions.
            </li>
            <li>
              <strong>Personal:</strong> Notifications, subscriptions, likes, saved, Chats.
            </li>
            <li>
              <strong>Publisher Studio</strong> (when eligible): Desks, publisher discussions, stats, trust.
            </li>
          </ul>

          <h2 id="support">Help &amp; contact</h2>
          <p>
            Email{" "}
            <a href="mailto:hello@xpertt.in" className="text-foreground underline-offset-4 hover:underline">
              hello@xpertt.in
            </a>{" "}
            or use the contact form on the{" "}
            <Link to="/" className="text-foreground underline-offset-4 hover:underline">
              home page
            </Link>
            . Terms placeholders:{" "}
            <Link to="/terms" className="text-foreground underline-offset-4 hover:underline">
              Terms
            </Link>
            .
          </p>
        </div>
      </article>
    </PublicMarketingShell>
  );
}
