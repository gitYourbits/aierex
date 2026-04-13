import { useState } from "react";
import { resolveMediaUrl } from "@/utils/mediaUrl";
import { cn } from "@/lib/utils";

type AvatarOrInitialProps = {
  /** Raw URL from API (relative `/api/uploads/...`, absolute https, or legacy `/uploads/...`). */
  imageUrl?: string | null;
  /** Used for the initial and accessible label when no image. */
  name: string;
  className?: string;
  imgClassName?: string;
};

/**
 * Renders profile image when `imageUrl` resolves and loads; otherwise shows first initial.
 * Handles broken URLs (404) via `onError` — common when API base and static hosts diverge.
 */
export function AvatarOrInitial({ imageUrl, name, className, imgClassName }: AvatarOrInitialProps) {
  const [failed, setFailed] = useState(false);
  const resolved = resolveMediaUrl(imageUrl);
  const initial = (name?.trim()?.charAt(0) || "?").toUpperCase();
  const showImg = Boolean(resolved) && !failed;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-full",
        showImg ? "bg-muted/40" : "bg-muted",
        className,
      )}
    >
      {showImg ? (
        <img
          src={resolved}
          alt=""
          className={cn("h-full w-full object-cover", imgClassName)}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center text-[15px] font-semibold tabular-nums text-foreground"
          aria-hidden
        >
          {initial}
        </div>
      )}
    </div>
  );
}
