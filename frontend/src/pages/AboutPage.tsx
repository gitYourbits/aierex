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
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-foreground/72">About {PLATFORM_NAME}</p>
          <h1 className="mt-2 text-2xl font-medium tracking-tight text-foreground md:text-3xl">
            Aierex is a smart expertise browser, not another endless chat box
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-foreground/88">
            The name {PLATFORM_NAME} is derived from{" "}
            <strong>AI</strong> <strong>Er</strong>a <strong>Ex</strong>pertise delivery.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-foreground/88">
            Tired of searching for answers to everyday questions, or wishing you had a trusted expert to help across study,
            work, and life in a more streamlined way? Here is {PLATFORM_NAME}: one place to{" "}
            <strong>browse desks</strong> maintained by real experts, ask{" "}
            <strong>
              {ASSISTANT_NAME}, the advanced in-platform AI assistant
            </strong>
            , questions that stay <strong>grounded in what they uploaded</strong>, and join <strong>community</strong> when a
            conversation beats a solo prompt. You get help that can point to <strong>sources</strong>, not just fluency.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-foreground/88">
            <strong>Publisher</strong> is our product term for <strong>experts and professionals</strong> who run a channel
            here: they create desks, upload materials, and can be discovered when they opt in. Everywhere else on this page we
            say <strong>experts</strong> or <strong>professionals</strong> because that is who you are looking for.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-foreground/88">
            You already know what general-purpose AI can feel like: long answers and guesswork when you needed proof.{" "}
            {PLATFORM_NAME} is different by design. We call it an <strong>AI expertise browser</strong>: living channels of
            knowledge, experts you can follow, and AI tied to <strong>documents and reputation</strong>, not only a system
            prompt. You are not stuck in a product that pretends the world stopped updating; expertise stays on a desk you can
            return to, and the network keeps moving with the people who maintain it.
          </p>
        </header>

        <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:scroll-mt-24 prose-headings:font-medium prose-headings:tracking-tight prose-headings:text-foreground prose-p:text-foreground/88 prose-p:leading-relaxed prose-li:text-foreground/88 prose-strong:text-foreground">
          <h2 id="what">What this is, for you</h2>
          <p>
            <strong>If you are learning or deciding:</strong> stop searching the whole internet without a map. You follow
            desks and experts, open material that matches your goal, and ask questions in context so answers can point back to{" "}
            <strong>sources</strong> instead of vibes. When back-and-forth on a desk still is not enough, you have{" "}
            <strong>discussions</strong> and, over time, clearer ways to reach a human expert. We are investing in that path
            on purpose.
          </p>
          <p>
            <strong>If you publish or consult:</strong> you turn what you know into a <strong>desk</strong> others can browse
            and query. You upload what you stand behind, earn trust signals over time, and join threads where clarification
            helps everyone. We are building <strong>usage-aligned economics</strong> and creator-facing tools so value can
            flow back to you. Early programs may look like credits, earnings dashboards, or beta rules; we will always label
            what is live versus experimental.
          </p>

          <h2 id="how">How it works</h2>
          <p>
            <strong>You as a reader</strong> sign in, use the <strong>Home</strong> feed (Desks, Discussions, Sites), filter
            by topic, and open desks. When you run <strong>Q&amp;A or chat</strong> scoped to a desk, we constrain answers to
            that desk&apos;s material so you can see <strong>where information came from</strong>. You can save desks, react,
            and subscribe. Subscriptions influence how desks surface <strong>for you</strong>.
          </p>
          <p>
            <strong>You as an expert or professional</strong> apply, then maintain desks on your <strong>site</strong> (your
            channel here). You upload supported documents, describe what a desk is for, and show up in discussions when it
            helps. We surface trust and activity so readers judge you over time, not off one headline.
          </p>

          <h2 id="platform-guide">End-to-end: how to use {PLATFORM_NAME}</h2>
          <p>
            Below we walk you through <strong>every major flow</strong> you will actually click through, from anonymous
            browsing to signed-in reading, discussions, and expert discovery.
          </p>

          <h3 className="!text-base !mt-6">1. Visiting without an account</h3>
          <p>
            From the <strong>landing page</strong> you can read our story, use <strong>Ask the Public Guide</strong> for
            one-shot questions about how {PLATFORM_NAME} works (keep each message self-contained), browse{" "}
            <strong>trending desks</strong> and <strong>top experts</strong> (a curated sample of public activity, not a full
            directory), scan <strong>trending topics</strong>, and reach us via <strong>Contact</strong>. Opening a desk from
            here matches the public desk view you get after sign-in. When you want a persistent profile, subscriptions, and a
            personalized home, use <strong>Get started</strong> or <strong>Log in</strong>.
          </p>

          <h3 className="!text-base !mt-6">2. Creating an account and signing in</h3>
          <p>
            <strong>Sign up</strong> gives you a reader account. Expert workspace features unlock through a separate path in{" "}
            <strong>Settings</strong> (application and approval where required). <strong>Log in</strong> restores your
            session, subscriptions, saved desks, and notifications. If you followed a deep link to a desk or discussion,
            signing in usually returns you there, depending on the link.
          </p>

          <h3 className="!text-base !mt-6">3. Home after sign-in</h3>
          <p>
            <strong>Home</strong> has tabs: <strong>Desks</strong> (knowledge desks with personalization and categories),{" "}
            <strong>Discussions</strong> (threads you have not joined yet; your own threads sit under{" "}
            <strong>Social → Community</strong>), and <strong>Sites</strong> (expert profiles that opted in and ship at least
            one <strong>public</strong> desk. This is a discovery list, not every user on the platform). Use categories and
            search to narrow the tab you are on. Optional <strong>History</strong> mode (URL-driven) pulls your recent activity
            into one place.
          </p>

          <h3 className="!text-base !mt-6">4. Desks: browse, read, and ask grounded questions</h3>
          <p>
            Open a desk card for its description, trust signals, documents, and actions. Run <strong>Q&amp;A or chat</strong>{" "}
            scoped to that desk so answers stay tied to the expert&apos;s material. You can <strong>like</strong>,{" "}
            <strong>save</strong>, and <strong>subscribe</strong>. This is where document-grounded work belongs. It is not
            generic open-web chat.
          </p>

          <h3 className="!text-base !mt-6">5. Community discussions</h3>
          <p>
            <strong>Social → Community</strong> lists discussions you participate in; <strong>Home → Discussions</strong> helps
            you discover new threads. Replies and participants work as you expect; where enabled, you also get an in-discussion
            assistant. If you need citations back to files, use desk-scoped Q&amp;A, not only a free-form thread.
          </p>

          <h3 className="!text-base !mt-6">6. Experience desks</h3>
          <p>
            Under <strong>Social → Experience desks</strong> you can publish short standalone posts that open as standard
            discussions: hypotheses, notes, and ideas, without attaching a full document set. Lighter than a knowledge desk,
            same discussion backbone.
          </p>

          <h3 className="!text-base !mt-6">7. Profile, settings, and expert workspace</h3>
          <p>
            Your <strong>profile</strong> is how you present yourself; update name, bio, and avatar where the product allows.{" "}
            <strong>Settings</strong> holds long-running choices: applying to run desks, opt-in, and workspace access after
            approval. When you publish and opt into visibility, you can surface a public expert presence.
          </p>

          <h3 className="!text-base !mt-6">8. Public expert pages</h3>
          <p>
            Opted-in experts can have a <strong>public expert page</strong>, often linked from desk cards and Home → Sites. If
            someone has not opted in or has no public desks, you will not find them in discovery lists; use a direct link or
            your organization&apos;s invite if that is how you were introduced.
          </p>

          <h3 className="!text-base !mt-6">9. Assistant, notifications, and policies</h3>
          <p>
            The in-product assistant (branded <strong>{ASSISTANT_NAME}</strong> where you see it) helps with features and next
            steps. The <strong>notifications</strong> bell surfaces activity tied to your account. Rules of use live in{" "}
            <Link to="/terms" className="text-foreground underline-offset-4 hover:underline">
              Terms &amp; conditions
            </Link>
            . This page stays high-level on purpose.
          </p>

          <h2 id="desks">Desks in plain language</h2>
          <p>
            <strong>Information desks</strong> are where you get a <strong>daily trial allowance</strong> of assistant use so you can sample
            desk-style, document-grounded Q&amp;A before purchasing credits. Your remaining trial and reset timing appear on{" "}
            <strong>Billing → Credits</strong> after you sign in (exact numbers depend on current product rules).
          </p>
          <p>
            When you use paid <strong>knowledge-desk</strong> chat, it draws from <strong>credits you buy</strong> after any daily trial on
            information desks is used up for that day. What costs credits is always shown before you spend.
          </p>
          <p>
            A <strong>knowledge desk</strong> is a structured, document-backed collection: files, descriptions, tags, and
            visibility readers can query. An <strong>experience desk</strong> uses the same product area for short posts and
            threads with real context, at your own pace, instead of only live chat. That is what we mean when we contrast desk
            workflows with generic chat: you leave a trail others can follow. Some desks may be easier to try without a paywall;
            that depends on how experts configure visibility and how billing is set for that desk.
          </p>

          <h2 id="assistant">{ASSISTANT_NAME} and transparency</h2>
          <p>
            You will meet {ASSISTANT_NAME} in platform guidance, desk-scoped Q&amp;A, and in-discussion flows where the
            assistant is enabled. We optimize for <strong>traceability</strong> (sources and desk-owner context) over
            open-ended speculation.
            You should still read critically: no assistant replaces your judgment in high-stakes domains.
          </p>

          <h2 id="beta">Beta</h2>
          <p>
            {PLATFORM_NAME} is in <strong>beta</strong>: core flows run against live services, but interfaces, economics, and
            policies may evolve. We ship carefully. Safety, clarity, and fair treatment of experts and readers come first as we
            roll features forward.
          </p>

          <h2 id="next">What we are building next</h2>
          <p>
            You should expect the product to go deeper on real work, not a laundry list of vapor. On the roadmap:{" "}
            <strong>consult-style bridges</strong> between experts and readers when desk messaging alone is not enough;{" "}
            <strong>stronger revenue tools</strong> so people who maintain quality material participate in upside; and{" "}
            <strong>richer personal and private workflows</strong> so you can organize and query trusted material as those
            capabilities mature. We announce timelines and packaging when they are ready, not here as a spec sheet.
          </p>
          <p>
            We also hear you on study communities, cohort-style learning, and creator-owned desks for books and long-form
            work. Those directions fit how desks and experts already behave, and we intend to make them more first-class as the
            product grows. If you have a use case we should prioritize, tell us via{" "}
            <Link to="/" className="text-foreground underline-offset-4 hover:underline">
              Contact
            </Link>
            .
          </p>

          <h2 id="contact">Contact</h2>
          <p>
            Email{" "}
            <a href="mailto:hello@aierex.com" className="text-foreground underline-offset-4 hover:underline">
              hello@aierex.com
            </a>
            , or use the contact section on the{" "}
            <Link to="/" className="text-foreground underline-offset-4 hover:underline">
              home page
            </Link>
            . The{" "}
            <Link to="/terms" className="text-foreground underline-offset-4 hover:underline">
              Terms &amp; conditions
            </Link>{" "}
            spell out the rules.
          </p>
        </div>
      </article>
    </PublicMarketingShell>
  );
}
