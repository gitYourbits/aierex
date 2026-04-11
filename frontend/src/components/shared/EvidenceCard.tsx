import { cn } from "@/lib/utils";
import type { Citation, CitationRetrievalDetail } from "@/types";
import { FileText, Globe, Users, MessageSquare, ExternalLink, Star, FileSearch } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EvidenceCardProps {
  citation: Citation;
  rank?: number;
  className?: string;
  /** When set, user can open transparency UI for chunks tied to this citation. */
  retrievalDetail?: CitationRetrievalDetail | null;
  onViewRetrieval?: () => void;
}

const sourceTypeConfig = {
  document: { icon: FileText, label: "Document", color: "text-primary" },
  web: { icon: Globe, label: "Web", color: "text-blue-500" },
  expert: { icon: Users, label: "Expert", color: "text-trust-verified" },
  thread: { icon: MessageSquare, label: "Thread", color: "text-trust-contested" },
};

function RelevanceStars({ score }: { score: number }) {
  const filled = Math.round(score * 5);
  return (
    <div className="flex gap-0.5" aria-label={`Relevance: ${Math.round(score * 100)}%`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            "h-3 w-3",
            i <= filled ? "fill-confidence-med text-confidence-med" : "fill-muted text-muted-foreground/30"
          )}
        />
      ))}
    </div>
  );
}

export function EvidenceCard({ citation, rank, className, retrievalDetail, onViewRetrieval }: EvidenceCardProps) {
  const typeConfig = sourceTypeConfig[citation.source_type];
  const Icon = typeConfig.icon;
  const canInspect =
    Boolean(onViewRetrieval) &&
    Boolean(
      retrievalDetail?.document_detail_path?.trim() ||
        (retrievalDetail?.chunks && retrievalDetail.chunks.length > 0),
    );

  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-3.5 space-y-2 card-hover",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {rank !== undefined && (
            <span className="shrink-0 w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-medium flex items-center justify-center">
              {rank}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground truncate">{citation.source_title}</p>
            {citation.author && (
              <p className="text-xs text-muted-foreground">{citation.author}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <RelevanceStars score={citation.relevance_score} />
          {citation.url && (
            <a href={citation.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-primary transition-colors">
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      <div className="bg-muted/50 rounded-md px-3 py-2">
        <p className="text-xs text-muted-foreground leading-relaxed italic">&ldquo;{citation.excerpt}&rdquo;</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className={cn("flex items-center gap-1 text-xs font-medium", typeConfig.color)}>
          <Icon className="h-3 w-3" />
          {typeConfig.label}
        </span>
        {citation.page && (
          <span className="text-xs text-muted-foreground">p. {citation.page}</span>
        )}
        <span className="text-xs text-muted-foreground ml-auto">
          Relevance: {Math.round(citation.relevance_score * 100)}%
        </span>
        {canInspect ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-xs shrink-0"
            onClick={onViewRetrieval}
          >
            <FileSearch className="h-3 w-3" />
            Passages
          </Button>
        ) : null}
      </div>
    </div>
  );
}
