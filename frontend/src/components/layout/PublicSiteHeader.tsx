import { Link } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/theme";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { PLATFORM_NAME } from "@/constants/branding";

type HeaderVariant = "solid" | "blend";

export function PublicSiteHeader({ variant = "solid" }: { variant?: HeaderVariant }) {
  const { theme, setTheme } = useTheme();
  const { isAuthenticated } = useAuth();
  const isDark = theme === "dark";

  return (
    <header
      className={cn(
        "sticky top-0 z-20 border-b backdrop-blur-xl",
        variant === "blend"
          ? "border-border/50 dark:border-border/45 bg-background/52 dark:bg-background/48 supports-[backdrop-filter]:bg-background/46 supports-[backdrop-filter]:dark:bg-background/42"
          : "border-border/60 bg-background/95 supports-[backdrop-filter]:bg-background/90 dark:border-border/50",
      )}
    >
      <div className="mx-auto flex h-14 w-full min-w-0 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4">
        <Link
          to="/"
          className={cn(
            "inline-flex shrink-0 items-center gap-2.5 font-medium tracking-[-0.02em] text-foreground",
            variant === "blend" ? "text-[15px]" : "text-[13px]",
          )}
        >
          <img
            src="/aierex_icon.png"
            alt=""
            aria-hidden
            className={cn(
              "shrink-0 object-contain opacity-95",
              isDark ? "invert brightness-110" : "",
              variant === "blend"
                ? "h-12 w-12 sm:h-[3.25rem] sm:w-[3.25rem]"
                : "h-11 w-11 sm:h-12 sm:w-12",
            )}
          />
          {PLATFORM_NAME}
        </Link>
        <nav className="hidden min-w-0 items-center gap-1 sm:flex sm:gap-2" aria-label="Site">
          <Link
            to="/about"
            className={cn(
              "rounded-md px-2.5 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground",
              variant === "blend" ? "text-sm" : "text-xs",
            )}
          >
            About
          </Link>
          <Link
            to="/terms"
            className={cn(
              "rounded-md px-2.5 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground",
              variant === "blend" ? "text-sm" : "text-xs",
            )}
          >
            Terms
          </Link>
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => setTheme(isDark ? "light" : "dark")}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          {isAuthenticated ? (
            <Button asChild size="sm" className="h-9">
              <Link to="/home">Open app</Link>
            </Button>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost" size="sm" className="h-9">
                  Log in
                </Button>
              </Link>
              <Link to="/signup">
                <Button size="sm" className="h-9">
                  Sign up
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
