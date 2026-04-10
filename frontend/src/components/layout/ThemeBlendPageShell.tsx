import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/theme";
import { AmbientLandingBackground } from "@/components/landing/AmbientLandingBackground";

const authFormCard =
  "w-full max-w-sm rounded-2xl border border-border/80 bg-card/95 p-6 shadow-sm backdrop-blur-md transition-[border-color,box-shadow,transform] duration-300 hover:border-info/38 dark:hover:border-success/42 motion-safe:hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_hsl(var(--info)/0.16),0_14px_44px_-16px_hsl(var(--info)/0.2)] dark:hover:shadow-[0_0_0_1px_hsl(var(--success)/0.2),0_14px_44px_-16px_hsl(var(--success)/0.24)]";

/**
 * Same starfield + ambient + glass header as the public landing; use on login/signup.
 */
export function ThemeBlendPageShell({ children }: { children: ReactNode }) {
  const { theme, setTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <div className="theme-blend-page landing-page-root relative min-h-screen bg-background text-foreground">
      <AmbientLandingBackground isDark={isDark} />
      <div className="relative z-10 flex min-h-screen flex-col">
        <header className="sticky top-0 z-20 border-b border-border/50 dark:border-border/45 bg-background/52 dark:bg-background/48 backdrop-blur-xl supports-[backdrop-filter]:bg-background/46 supports-[backdrop-filter]:dark:bg-background/42">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-[13px] font-medium tracking-[-0.02em] text-foreground"
            >
              <BookOpen className="h-[17px] w-[17px] opacity-90" aria-hidden />
              Xpert
            </Link>
            <Button
              variant="ghost"
              size="icon"
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              onClick={() => setTheme(isDark ? "light" : "dark")}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center p-4">{children}</div>
      </div>
    </div>
  );
}

export { authFormCard };
