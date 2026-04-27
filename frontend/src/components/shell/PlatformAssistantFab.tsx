import { useNavigate, useLocation } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useShellChrome } from "@/contexts/ShellChromeContext";
import { isChatShellPath } from "@/lib/chatShellPaths";
import { cn } from "@/lib/utils";
import { PLATFORM_NAME } from "@/constants/branding";

/**
 * Floating bottom-right launcher for the Platform Assistant.
 *
 * Visibility rules (visual-only — assistant logic and route stay unchanged):
 * - Hidden on chat list / chat room (those routes use their own composer).
 * - Hidden when the Home right sidebar is open (its "Ask AI" card is the trigger
 *   in that case so the FAB does not duplicate or overlap with the rail).
 *   `useShellChrome` exposes `isHomeRightRailApplicable` so this only suppresses
 *   on `/home` without `?sort=history`, which matches where the rail can render.
 */
export function PlatformAssistantFab() {
  const navigate = useNavigate();
  const location = useLocation();
  const { homeRightSidebarOpen, isHomeRightRailApplicable } = useShellChrome();

  if (isChatShellPath(location.pathname)) return null;
  if (isHomeRightRailApplicable && homeRightSidebarOpen) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          aria-label={`Open ${PLATFORM_NAME} platform assistant`}
          onClick={() => navigate("/assistant")}
          className={cn(
            "fixed z-40 bottom-5 right-5 sm:bottom-6 sm:right-6",
            "h-12 w-12 rounded-full p-0 shadow-lg",
            "bg-primary text-primary-foreground hover:bg-primary/90",
            "ring-1 ring-foreground/10 dark:ring-white/10",
          )}
        >
          <Sparkles className="h-5 w-5" aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="left" className="max-w-[14rem] text-xs leading-relaxed">
        Ask the platform assistant about {PLATFORM_NAME} or your activity.
      </TooltipContent>
    </Tooltip>
  );
}
