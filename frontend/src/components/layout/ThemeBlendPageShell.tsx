import type { ReactNode } from "react";
import { AmbientLandingBackground } from "@/components/landing/AmbientLandingBackground";
import { BetaBanner } from "@/components/shared/BetaBanner";
import { PublicSiteFooter } from "@/components/layout/PublicSiteFooter";
import { PublicSiteHeader } from "@/components/layout/PublicSiteHeader";
import { useTheme } from "@/lib/theme";

const authFormCard =
  "w-full max-w-sm rounded-2xl border border-border/80 bg-card/95 p-6 shadow-sm backdrop-blur-md transition-[border-color,box-shadow,transform] duration-300 hover:border-info/38 dark:hover:border-success/42 motion-safe:hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_hsl(var(--info)/0.16),0_14px_44px_-16px_hsl(var(--info)/0.2)] dark:hover:shadow-[0_0_0_1px_hsl(var(--success)/0.2),0_14px_44px_-16px_hsl(var(--success)/0.24)]";

/**
 * Same starfield + ambient + glass chrome as marketing pages; use on login/signup.
 */
export function ThemeBlendPageShell({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  return (
    <div className="theme-blend-page landing-page-root relative min-h-screen w-full min-w-0 bg-background text-foreground">
      <AmbientLandingBackground isDark={isDark} />
      <div className="relative z-10 flex min-h-screen w-full min-w-0 flex-col motion-safe:animate-public-shell-fade">
        <PublicSiteHeader variant="blend" />
        <BetaBanner marketing />
        <div className="flex flex-1 flex-col items-center justify-center p-4">{children}</div>
        <PublicSiteFooter variant="blend" />
      </div>
    </div>
  );
}

export { authFormCard };
