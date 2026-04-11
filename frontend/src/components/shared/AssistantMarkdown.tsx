import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

const CITATION_HREF_PREFIX = "xpert://citation/";

type Props = {
  content: string;
  className?: string;
  /** When set with `onCitationAnchorClick`, turns `[c-N]` in the model output into clickable anchors. */
  enableCitationAnchors?: boolean;
  onCitationAnchorClick?: (citationId: string) => void;
};

/**
 * Turn literal `[c-12]` markers into markdown links so react-markdown renders them as interactive anchors.
 */
function injectCitationMarkdownLinks(md: string): string {
  return md.replace(/\[c-(\d+)\]/g, (_m, num: string) => `[${num}](${CITATION_HREF_PREFIX}c-${num})`);
}

/**
 * Renders assistant / guide markdown (headings, lists, bold, hr, links) with theme-aware typography.
 */
export function AssistantMarkdown({
  content,
  className,
  enableCitationAnchors,
  onCitationAnchorClick,
}: Props) {
  const processed =
    enableCitationAnchors && onCitationAnchorClick ? injectCitationMarkdownLinks(content) : content;

  return (
    <div
      className={cn(
        "prose prose-sm dark:prose-invert max-w-none",
        "text-foreground [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        "prose-headings:font-medium prose-headings:text-foreground prose-headings:scroll-mt-4",
        "prose-p:leading-relaxed prose-p:text-foreground",
        "prose-li:my-1 prose-ul:my-2 prose-ol:my-2 prose-ul:list-disc prose-ol:list-decimal",
        "prose-strong:text-foreground prose-strong:font-medium",
        "prose-a:text-primary prose-a:no-underline hover:prose-a:underline",
        "prose-code:text-foreground prose-code:bg-muted/80 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-[0.85em] prose-code:before:content-none prose-code:after:content-none",
        "prose-pre:bg-muted prose-pre:border prose-pre:border-border",
        "prose-hr:border-border prose-hr:my-4",
        "prose-blockquote:border-l-primary prose-blockquote:text-muted-foreground",
        className,
      )}
    >
      <ReactMarkdown
        components={{
          a: ({ href, children, ...rest }) => {
            if (
              enableCitationAnchors &&
              onCitationAnchorClick &&
              typeof href === "string" &&
              href.startsWith(CITATION_HREF_PREFIX)
            ) {
              const citationId = href.slice(CITATION_HREF_PREFIX.length);
              return (
                <button
                  type="button"
                  className={cn(
                    "align-super inline-flex min-h-[1.25rem] min-w-[1.25rem] cursor-pointer items-center justify-center",
                    "rounded border border-primary/35 bg-primary/10 px-1 text-[0.65rem] font-semibold leading-none text-primary",
                    "transition-colors hover:bg-primary/20 hover:border-primary/50",
                    "no-underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  )}
                  title="View retrieved passages for this citation"
                  onClick={(e) => {
                    e.preventDefault();
                    onCitationAnchorClick(citationId);
                  }}
                >
                  {children}
                </button>
              );
            }
            const external =
              typeof href === "string" && (href.startsWith("http://") || href.startsWith("https://"));
            return (
              <a
                href={href}
                {...rest}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
}
