import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { PLATFORM_NAME } from "@/constants/branding";

type PublicSiteFooterProps = {
  variant?: "solid" | "blend";
  /** Extra in-page anchors used on the marketing home footer. */
  landingExtras?: boolean;
};

/**
 * Shared marketing footer: About & Terms for everyone; standard product links.
 */
export function PublicSiteFooter({ variant = "solid", landingExtras = false }: PublicSiteFooterProps) {
  const shell =
    variant === "blend"
      ? "border-t border-border/50 dark:border-border/45 bg-background/52 dark:bg-background/48 backdrop-blur-xl supports-[backdrop-filter]:bg-background/46 supports-[backdrop-filter]:dark:bg-background/42"
      : "border-t bg-background";

  const bodyClass = variant === "blend" ? "text-sm leading-relaxed" : "text-[11px] leading-relaxed";
  const labelClass =
    variant === "blend"
      ? "text-xs font-medium text-foreground tracking-wide uppercase text-muted-foreground"
      : "text-[11px] font-medium text-foreground tracking-wide uppercase text-muted-foreground";
  const titleClass = variant === "blend" ? "text-base font-medium text-foreground tracking-tight" : "text-[13px] font-medium text-foreground tracking-tight";

  return (
    <footer className={shell}>
      {/*
        Mobile-first: ~py-7 / gap-6 on small screens so the public footer doesn't
        visually crowd content above it on phones; expands to py-10 / gap-8 from
        sm: upward (matches the original marketing footer rhythm). Bottom padding
        respects iOS safe-area so the last link / link row is never obscured by
        the home indicator.
      */}
      <div className={cn("mx-auto grid w-full min-w-0 max-w-6xl grid-cols-2 gap-x-5 gap-y-6 px-3 py-7 sm:gap-x-8 sm:gap-y-8 sm:px-4 sm:py-10 md:grid-cols-4 pb-[max(env(safe-area-inset-bottom),1.75rem)]", bodyClass)}>
        <div className="space-y-2 col-span-2 md:col-span-1">
          <p className={titleClass}>{PLATFORM_NAME}</p>
          <p className="text-muted-foreground">
            AI-era browsing for knowledge, experience, and information—publishers, subscribers, and community in one place.
          </p>
        </div>
        <div className="space-y-2">
          <p className={labelClass}>Product</p>
          <Link to="/" className="block text-muted-foreground hover:text-foreground transition-colors">
            Home
          </Link>
          <Link to="/#top-authors" className="block text-muted-foreground hover:text-foreground transition-colors">
            Top publishers
          </Link>
          <Link to="/about" className="block text-muted-foreground hover:text-foreground transition-colors">
            About
          </Link>
          <Link to="/terms" className="block text-muted-foreground hover:text-foreground transition-colors">
            Terms
          </Link>
          {landingExtras ? (
            <>
              <Link to="/#explore-categories" className="block text-muted-foreground hover:text-foreground transition-colors">
                Categories
              </Link>
              <Link to="/#how-it-works" className="block text-muted-foreground hover:text-foreground transition-colors">
                How it works
              </Link>
              <Link to="/#faq" className="block text-muted-foreground hover:text-foreground transition-colors">
                FAQ
              </Link>
              <Link to="/#contact" className="block text-muted-foreground hover:text-foreground transition-colors">
                Contact
              </Link>
            </>
          ) : null}
        </div>
        <div className="space-y-2">
          <p className={labelClass}>Account</p>
          <Link to="/login" className="block text-muted-foreground hover:text-foreground transition-colors">
            Log in
          </Link>
          <Link to="/signup" className="block text-muted-foreground hover:text-foreground transition-colors">
            Sign up
          </Link>
          <Link to="/home" className="block text-muted-foreground hover:text-foreground transition-colors">
            App home
          </Link>
        </div>
        <div className="space-y-2">
          <p className={labelClass}>Company</p>
          <a href="mailto:hello@aierex.com" className="block text-muted-foreground hover:text-foreground transition-colors">
            Contact
          </a>
        </div>
      </div>
    </footer>
  );
}
