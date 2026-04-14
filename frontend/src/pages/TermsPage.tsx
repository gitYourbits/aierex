import { Link } from "react-router-dom";
import { PublicMarketingShell } from "@/components/layout/PublicMarketingShell";
import { PLATFORM_NAME } from "@/constants/branding";

/**
 * Placeholder terms & conditions — styling matches marketing shell; copy is not legal advice.
 */
export default function TermsPage() {
  return (
    <PublicMarketingShell>
      <article className="mx-auto max-w-3xl px-4 py-10 pb-16 motion-safe:animate-fade-in">
        <header className="mb-10 border-b border-border/60 pb-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Legal (draft)</p>
          <h1 className="mt-2 text-2xl font-medium tracking-tight text-foreground md:text-3xl">
            Terms &amp; Conditions (placeholder)
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            This document is a <strong>dummy template</strong> for layout and navigation testing only. It is not
            tailored to your jurisdiction, company, or data practices. Replace with counsel-approved terms before
            production launch.
          </p>
        </header>

        <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:font-medium prose-headings:tracking-tight prose-p:text-muted-foreground prose-p:leading-relaxed prose-li:text-muted-foreground prose-strong:text-foreground">
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-950/90 dark:border-amber-400/25 dark:bg-amber-400/[0.08] dark:text-amber-50/90">
            <strong>Beta notice:</strong> Features and policies may change without an update to this placeholder page.
            Refer to in-product messaging and your agreements with the operator for binding terms when they exist.
          </p>

          <h2>1. Acceptance</h2>
          <p>
            By accessing {PLATFORM_NAME} you agree to future, real terms of service once published. Until then, this page exists
            solely to exercise routing, typography, and theme blending in both light and dark modes.
          </p>

          <h2>2. Accounts</h2>
          <p>
            Accounts may require accurate registration data, secure passwords, and compliance with acceptable-use rules
            TBD. No warranties are made about uptime, retention, or export paths in this placeholder.
          </p>

          <h2>3. Content &amp; licenses</h2>
          <p>
            Publishers retain ownership of their uploads subject to the license they grant the platform. Readers receive
            whatever access scope the publisher defines. Do not upload third-party confidential data without permission.
          </p>

          <h2>4. Acceptable use (illustrative)</h2>
          <ul>
            <li>No unlawful, harassing, or deceptive activity.</li>
            <li>No attempts to breach isolation between tenants or users.</li>
            <li>No automated scraping that degrades service for others.</li>
          </ul>

          <h2>5. Disclaimers</h2>
          <p>
            AI-assisted answers may be incomplete or incorrect. You are responsible for verifying outputs, especially in
            high-risk domains (medical, legal, financial, safety). The service is provided “as is” in this stub.
          </p>

          <h2>6. Limitation of liability</h2>
          <p>
            To the maximum extent permitted by law, liability caps and exclusions will be defined in the final terms.
            This placeholder caps liability at <strong>zero dollars</strong> of reliance interest for demonstration
            purposes only.
          </p>

          <h2>7. Privacy</h2>
          <p>
            A dedicated privacy policy should describe data categories, subprocessors, retention, and regional rights.
            Until that ships, assume engineering logs exist for reliability and abuse prevention.
          </p>

          <h2>8. Changes</h2>
          <p>
            We may replace this text entirely. Continued use after real terms post will constitute acceptance unless
            otherwise stated.
          </p>

          <h2>9. Contact</h2>
          <p>
            Questions about this placeholder:{" "}
            <a href="mailto:hello@aierex.com" className="text-foreground underline-offset-4 hover:underline">
              hello@aierex.com
            </a>
            . Product context: see the{" "}
            <Link to="/about" className="text-foreground underline-offset-4 hover:underline">
              About
            </Link>{" "}
            page.
          </p>
        </div>
      </article>
    </PublicMarketingShell>
  );
}
