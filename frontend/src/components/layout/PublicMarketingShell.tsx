import type { ReactNode } from "react";
import { AmbientLandingBackground } from "@/components/landing/AmbientLandingBackground";
import { BetaBanner } from "@/components/shared/BetaBanner";
import { PublicSiteFooter } from "@/components/layout/PublicSiteFooter";
import { PublicSiteHeader } from "@/components/layout/PublicSiteHeader";
import { useTheme } from "@/lib/theme";
/**
 * Ambient background + glass header/footer for About, Terms, and similar public marketing pages.
 */
export function PublicMarketingShell({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  return (
    <div className="theme-blend-page landing-page-root relative min-h-screen w-full min-w-0 bg-background text-foreground">
      <AmbientLandingBackground isDark={isDark} />
      <div className="relative z-10 flex min-h-screen w-full min-w-0 flex-col motion-safe:animate-public-shell-fade">
        <PublicSiteHeader variant="blend" />
        <BetaBanner marketing />
        <main className="flex-1 w-full">{children}</main>
        <PublicSiteFooter variant="blend" />
      </div>
    </div>
  );
}
