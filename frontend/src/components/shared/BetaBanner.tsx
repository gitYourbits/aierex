import { useCallback, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "xpert_beta_banner_dismissed";

function readDismissed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

type BetaBannerProps = {
  /** Slightly more readable type on marketing / unauth landing (still compact). */
  marketing?: boolean;
};

const BETA_COPY =
  "Beta. Some UI areas are placeholders or simplified, but core journeys and logical flows run against the live backend end-to-end.";

/**
 * Beta line — warning-colored text only; optional larger type on marketing pages; dismiss persists per browser.
 */
export function BetaBanner({ marketing }: BetaBannerProps) {
  const [dismissed, setDismissed] = useState(() => (typeof window !== "undefined" ? readDismissed() : false));

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* ignore quota / private mode */
    }
    setDismissed(true);
  }, []);

  if (dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      className={cn(
        "flex max-w-full items-start justify-center gap-2 px-2 py-2 sm:items-center sm:gap-3 sm:px-3",
        marketing ? "text-xs sm:text-sm leading-snug" : "text-[11px] sm:text-xs leading-snug",
      )}
    >
      <p
        className={cn(
          "min-w-0 flex-1 text-pretty text-center text-warning break-words sm:flex-none",
          marketing && "sm:max-w-3xl",
        )}
      >
        {BETA_COPY}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-warning hover:bg-warning/10 hover:text-warning"
        aria-label="Dismiss beta notice"
        onClick={dismiss}
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
