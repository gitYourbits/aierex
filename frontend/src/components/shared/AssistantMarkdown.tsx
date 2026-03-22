import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

type Props = {
  content: string;
  className?: string;
};

/**
 * Renders assistant / guide markdown (headings, lists, bold, hr, links) with theme-aware typography.
 */
export function AssistantMarkdown({ content, className }: Props) {
  return (
    <div
      className={cn(
        "prose prose-sm dark:prose-invert max-w-none",
        "text-foreground [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        "prose-headings:font-semibold prose-headings:text-foreground prose-headings:scroll-mt-4",
        "prose-p:leading-relaxed prose-p:text-foreground",
        "prose-li:my-1 prose-ul:my-2 prose-ol:my-2 prose-ul:list-disc prose-ol:list-decimal",
        "prose-strong:text-foreground prose-strong:font-semibold",
        "prose-a:text-primary prose-a:no-underline hover:prose-a:underline",
        "prose-code:text-foreground prose-code:bg-muted/80 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-[0.85em] prose-code:before:content-none prose-code:after:content-none",
        "prose-pre:bg-muted prose-pre:border prose-pre:border-border",
        "prose-hr:border-border prose-hr:my-4",
        "prose-blockquote:border-l-primary prose-blockquote:text-muted-foreground",
        className,
      )}
    >
      <ReactMarkdown>{content}</ReactMarkdown>
    </div>
  );
}
