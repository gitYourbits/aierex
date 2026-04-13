import { Link } from "react-router-dom";
import { PublicMarketingShell } from "@/components/layout/PublicMarketingShell";
import { PLATFORM_NAME, ASSISTANT_NAME } from "@/constants/branding";

/**
 * Public marketing About page. Detailed internal roadmap notes live in `docs/about.md`.
 */
export default function AboutPage() {
  return (
    <PublicMarketingShell>
      <article className="mx-auto max-w-3xl px-4 py-10 pb-16 motion-safe:animate-fade-in">
        <header className="mb-10 border-b border-border/60 pb-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">About {PLATFORM_NAME}</p>
          <h1 className="mt-2 text-2xl font-medium tracking-tight text-foreground md:text-3xl">
            Browse knowledge and experience—with evidence, not guesswork
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            The {PLATFORM_NAME} team built this platform so people can explore <strong>desks</strong> curated by publishers,
            ask questions with AI that stays <strong>grounded in real documents</strong>, and join{' '}
            <strong>community discussions</strong> where claims can be checked instead of amplified by noise. The assistant
            name you see in the product is <strong>{ASSISTANT_NAME}</strong>.
          </p>
        </header>

        <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:scroll-mt-24 prose-headings:font-medium prose-headings:tracking-tight prose-p:text-muted-foreground prose-p:leading-relaxed prose-li:text-muted-foreground prose-strong:text-foreground">
          <h2 id="what">What {PLATFORM_NAME} is</h2>
          <p>
            {PLATFORM_NAME} is an <strong>AI information browser</strong>: a place to discover publisher-maintained{' '}
            <strong>desks</strong> (collections of material you can open and query), follow publishers you trust, and take
            part in open conversations. Answers are meant to cite sources and reflect publisher reputation—not to invent
            facts from the open web.
          </p>

          <h2 id="how">How it works</h2>
          <p>
            <strong>Readers</strong> sign in, browse the home feed, filter by topics, and open desks. Each desk can include
            documents and metadata; when you run Q&amp;A or chat scoped to a desk, responses are constrained to that
            material so you can see <strong>where information came from</strong>. You can save desks, like them, and follow
            publishers. A separate <strong>community</strong> area hosts platform-wide discussions; shorter standalone posts
            and async conversations live under <strong>experience desks</strong> in the product navigation.
          </p>
          <p>
            <strong>Publishers</strong> apply to join, then maintain desks on their <strong>site</strong> (their channel on
            the platform). They upload supported documents, describe what a desk is for, and participate in discussions where
            clarification helps everyone. Trust and activity signals are surfaced so readers can judge reliability over
            time—not from a single headline.
          </p>

          <h2 id="platform-guide">End-to-end: how to use the platform</h2>
          <p>
            The sections below walk through <strong>every major public-facing flow</strong>—from anonymous browsing to signed-in
            reading, discussions, and publisher discovery—so you know what to click and what to expect.
          </p>

          <h3 className="!text-base !mt-6">1. Visiting without an account</h3>
          <p>
            From the <strong>landing page</strong> you can read the product story, use <strong>Ask the Public Guide</strong>{' '}
            (one-shot questions about how {PLATFORM_NAME} works—each message should be self-contained), browse{' '}
            <strong>trending desks</strong> and <strong>top publishers</strong> (a curated sample of public activity, not a
            full directory), scan <strong>trending topics</strong>, and send a message via <strong>Contact</strong>. Opening a
            desk from here uses the same public desk view you get after sign-in. Use <strong>Get started</strong> or{' '}
            <strong>Log in</strong> when you are ready for a persistent profile, subscriptions, and personalized home.
          </p>

          <h3 className="!text-base !mt-6">2. Creating an account and signing in</h3>
          <p>
            <strong>Sign up</strong> creates a reader account (publisher features require a separate opt-in flow in{' '}
            <strong>Settings</strong>). <strong>Log in</strong> restores your session, subscriptions, saved desks, and
            notification history. If you land on a deep link (for example a desk or discussion), signing in typically returns
            you to that destination depending on the link you followed.
          </p>

          <h3 className="!text-base !mt-6">3. Home after sign-in</h3>
          <p>
            The <strong>Home</strong> area is organized into tabs: <strong>Desks</strong> (knowledge desks you can open, with
            personalization and category filters), <strong>Discussions</strong> (community threads you have not joined yet—your
            own threads appear under <strong>Social → Community</strong>), and <strong>Sites</strong> (publisher profiles that
            have opted in and published at least one <strong>public</strong> desk—this is a discovery list, not every user on
            the platform). Use the category strip and search field to narrow what you see on the current tab. Optional{' '}
            <strong>History</strong> mode (when enabled in the URL) shows your recent activity in one place.
          </p>

          <h3 className="!text-base !mt-6">4. Desks: browse, read, and ask grounded questions</h3>
          <p>
            Open any desk card to see its description, trust signals, documents, and actions. Run <strong>Q&amp;A or chat</strong>{' '}
            scoped to that desk so answers stay tied to the publisher&apos;s material. You can <strong>like</strong>,{' '}
            <strong>save</strong>, and <strong>subscribe</strong> to the publisher; subscriptions influence how their desks rank
            in your feed. Desk pages are the right place for document-grounded work; they are not generic open-web chat.
          </p>

          <h3 className="!text-base !mt-6">5. Community discussions</h3>
          <p>
            <strong>Social → Community</strong> lists discussions you participate in; <strong>Home → Discussions</strong>{' '}
            helps you discover new threads. Thread detail behaves like a normal discussion: replies, participants, and (where
            enabled) the in-discussion assistant. Some content may reference desks or claims—use desk-scoped Q&amp;A when you
            need citations back to files.
          </p>

          <h3 className="!text-base !mt-6">6. Experience desks</h3>
          <p>
            Under <strong>Social → Experience desks</strong> you can publish short standalone posts that open as standard
            discussions. They are meant for hypotheses, notes, and ideas without attaching a full document set—lighter than a
            knowledge desk but still part of the same discussion system.
          </p>

          <h3 className="!text-base !mt-6">7. Profile, settings, and becoming a publisher</h3>
          <p>
            Your <strong>profile</strong> shows how you present to others; update name, bio, and avatar where the product
            allows. <strong>Settings</strong> is where long-running choices live— including applying to become a{' '}
            <strong>publisher</strong>, managing opt-in, and workspace access when approved. Publishers maintain desks and
            appear on public publisher pages when they opt into public visibility.
          </p>

          <h3 className="!text-base !mt-6">8. Public publisher pages</h3>
          <p>
            Each opted-in publisher can have a <strong>public publisher page</strong> (often linked from desk cards and Home →
            Sites). If someone has not opted in or has no public desks, they will not appear in discovery lists—open their
            content via a direct link or invitation if your organization uses one.
          </p>

          <h3 className="!text-base !mt-6">9. Assistant, notifications, and policies</h3>
          <p>
            The product <strong>assistant</strong> (see branding in-app) can explain features and next steps. The{' '}
            <strong>notifications</strong> bell surfaces activity that matters to your account. Legal and usage rules are in{' '}
            <Link to="/terms" className="text-foreground underline-offset-4 hover:underline">
              Terms &amp; conditions
            </Link>
            ; the marketing <Link to="/" className="text-foreground underline-offset-4 hover:underline">
              home page
            </Link>{' '}
            and this About page stay high-level by design.
          </p>

          <h2 id="desks">Desks in plain language</h2>
          <p>
            A <strong>knowledge desk</strong> is a structured, document-backed collection: files, descriptions, tags, and
            access rules readers can query. An <strong>experience desk</strong> is the same product area used for async,
            conversation-style posts tied to real context—not generic chat. Some desks may be tagged or presented so they
            are easier to try without a paywall; specifics depend on how publishers configure visibility.
          </p>

          <h2 id="assistant">{ASSISTANT_NAME} and transparency</h2>
          <p>
            {ASSISTANT_NAME} appears where the product offers help: platform guidance, desk-scoped Q&amp;A, and in
            discussion flows where enabled. The intent is <strong>traceability</strong>—showing sources and publisher
            context—rather than open-ended speculation.
          </p>

          <h2 id="beta">Beta</h2>
          <p>
            {PLATFORM_NAME} is in <strong>beta</strong>: core flows run against live services, but interfaces and policies
            may evolve. The team prioritizes safety, clarity, and fair treatment of publishers and readers as features roll
            out.
          </p>

          <h2 id="next">What&apos;s on the way</h2>
          <p>
            The roadmap includes capabilities that make the platform more useful for real-world work—without turning this
            page into a spec sheet. Expect continued investment in{' '}
            <strong>consultancy-style services</strong> that connect experts and readers when async desks are not enough,{' '}
            <strong>revenue tools for publishers</strong> so value flows back to people who maintain quality material, and{' '}
            <strong>richer personal and private workflows</strong> so individuals can organize and query their own trusted
            corpora as those features mature. Timelines and packaging are announced when they are ready.
          </p>

          <h2 id="contact">Contact</h2>
          <p>
            Email{" "}
            <a href="mailto:hello@xpertt.in" className="text-foreground underline-offset-4 hover:underline">
              hello@xpertt.in
            </a>
            , or use the contact section on the{" "}
            <Link to="/" className="text-foreground underline-offset-4 hover:underline">
              home page
            </Link>
            . The{" "}
            <Link to="/terms" className="text-foreground underline-offset-4 hover:underline">
              Terms &amp; conditions
            </Link>{" "}
            describe rules of use.
          </p>
        </div>
      </article>
    </PublicMarketingShell>
  );
}
