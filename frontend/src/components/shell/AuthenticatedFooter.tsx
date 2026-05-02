import { Link } from "react-router-dom";
import { PLATFORM_NAME } from "@/constants/branding";

/**
 * Authenticated app footer.
 *
 * Sizing is mobile-first: tighter padding and gaps on small screens so that on
 * pages with tall content (forms, lists) the footer never visually crowds the
 * actionable area above it. ``pb-[max(env(safe-area-inset-bottom),1.5rem)]``
 * adds bottom padding equal to whichever is larger between iOS' home-indicator
 * inset and our 1.5rem baseline, so the last footer link is never obscured by
 * the device chrome on iPhone / Android gesture bars.
 *
 * The brand description spans both columns on the smallest viewport so the
 * link grids stay readable; from ``sm:`` upward the layout reverts to the
 * familiar 2-up / 4-up balance.
 */
export function AuthenticatedFooter() {
  return (
    <footer className="shrink-0 border-t bg-background/95 backdrop-blur-sm supports-[backdrop-filter]:bg-background/80">
      <div className="max-w-6xl mx-auto grid grid-cols-2 gap-x-5 gap-y-6 px-4 py-6 text-xs sm:grid-cols-2 sm:gap-x-6 sm:gap-y-7 sm:px-5 sm:py-7 md:grid-cols-4 md:gap-6 md:py-8 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="col-span-2 space-y-2 md:col-span-1">
          <p className="text-sm font-medium text-foreground">{PLATFORM_NAME}</p>
          <p className="text-muted-foreground leading-relaxed">
            Browse knowledge and experience desks, connect with publishers, and use {PLATFORM_NAME}&apos;s AI where it helps.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Product</p>
          <Link to="/home" className="block text-muted-foreground hover:text-foreground transition-colors">Home</Link>
          <Link to="/explore" className="block text-muted-foreground hover:text-foreground transition-colors">Explore</Link>
          <Link to="/knowledgebases" className="block text-muted-foreground hover:text-foreground transition-colors">Desks</Link>
          <Link to="/community" className="block text-muted-foreground hover:text-foreground transition-colors">Discussions</Link>
          <Link to="/chats" className="block text-muted-foreground hover:text-foreground transition-colors">Chats</Link>
          <Link to="/about" className="block text-muted-foreground hover:text-foreground transition-colors">About</Link>
          <Link to="/terms" className="block text-muted-foreground hover:text-foreground transition-colors">Terms</Link>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">For you</p>
          <Link to="/home" className="block text-muted-foreground hover:text-foreground transition-colors">Feed</Link>
          <Link to="/assistant" className="block text-muted-foreground hover:text-foreground transition-colors">Assistant</Link>
          <Link to="/trust" className="block text-muted-foreground hover:text-foreground transition-colors">Trust & reputation</Link>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Account</p>
          <Link to="/settings" className="block text-muted-foreground hover:text-foreground transition-colors">Settings</Link>
          <a href="mailto:hello@aierex.com" className="block text-muted-foreground hover:text-foreground transition-colors">Contact</a>
        </div>
      </div>
    </footer>
  );
}
