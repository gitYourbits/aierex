import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useShellChrome } from "@/contexts/ShellChromeContext";
import { isChatShellPath } from "@/lib/chatShellPaths";
import { cn } from "@/lib/utils";
import { PLATFORM_NAME } from "@/constants/branding";

/**
 * Right rail visibility threshold — must stay in sync with `RightSidebar`'s
 * `hidden lg:flex` class. Tailwind's `lg` breakpoint is 1024px, so the rail
 * only ever paints at viewports ≥1024px even when its open/closed state says
 * "open". The FAB needs the same width awareness, otherwise a leftover
 * "open" state from a desktop session (or the default-true initial state)
 * would suppress the FAB on phones/tablets where the rail can't render — the
 * exact bug being fixed here.
 */
const RIGHT_RAIL_MIN_QUERY = "(min-width: 1024px)";

function useIsLgViewport(): boolean {
  const [isLg, setIsLg] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      // SSR / non-DOM environment: assume desktop so we don't briefly flash the
      // FAB during hydration on a desktop session where the rail is open.
      return true;
    }
    return window.matchMedia(RIGHT_RAIL_MIN_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(RIGHT_RAIL_MIN_QUERY);
    const handler = (e: MediaQueryListEvent) => setIsLg(e.matches);
    setIsLg(mql.matches);
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", handler);
      return () => mql.removeEventListener("change", handler);
    }
    // Safari < 14 fallback
    mql.addListener(handler);
    return () => mql.removeListener(handler);
  }, []);

  return isLg;
}

/**
 * Floating bottom-right launcher for the Platform Assistant.
 *
 * Visibility rules (visual-only — assistant logic and route stay unchanged):
 * - Hidden on chat list / chat room (those routes use their own composer).
 * - Hidden ONLY when the Home right sidebar is *actually painted on screen* —
 *   that is: applicable route (`/home` without `?sort=history`), open state,
 *   AND the viewport is ≥`lg` (the rail uses `hidden lg:flex`). On smaller
 *   screens the rail is `display:none` regardless of its open/closed flag, so
 *   the FAB must always show there — otherwise mobile users have no entry
 *   point to the platform assistant. This matches the user's intent that the
 *   FAB shows whenever the right sidebar is closed *or not applicable at all*.
 */
export function PlatformAssistantFab() {
  const navigate = useNavigate();
  const location = useLocation();
  const { homeRightSidebarOpen, isHomeRightRailApplicable } = useShellChrome();
  const isLgViewport = useIsLgViewport();

  if (isChatShellPath(location.pathname)) return null;
  if (isHomeRightRailApplicable && homeRightSidebarOpen && isLgViewport) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          aria-label={`Open ${PLATFORM_NAME} platform assistant`}
          onClick={() => navigate("/assistant")}
          className={cn(
            // Bottom-right anchor with breathing room that scales up on larger
            // screens so the FAB never sits flush against a phone bezel.
            "fixed z-40 bottom-5 right-5 sm:bottom-6 sm:right-6",
            // Size scale: 52px on phones (still tap-target compliant and clearly
            // visible without crowding small viewports) → 56px on sm+ which is
            // Material's "regular FAB" baseline. Icon scales 22px → 24px to
            // match. Keeps the launcher noticeable on every device class without
            // dominating the layout on small screens.
            "h-[52px] w-[52px] sm:h-14 sm:w-14 rounded-full p-0 shadow-lg",
            "bg-primary text-primary-foreground hover:bg-primary/90",
            "ring-1 ring-foreground/10 dark:ring-white/10",
          )}
        >
          <Sparkles className="h-[22px] w-[22px] sm:h-6 sm:w-6" aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="left" className="max-w-[14rem] text-xs leading-relaxed">
        Ask the platform assistant about {PLATFORM_NAME} or your activity.
      </TooltipContent>
    </Tooltip>
  );
}
