import { Link } from "react-router-dom";
import { FileSearch } from "lucide-react";
import type { CitationRetrievalDetail } from "@/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: CitationRetrievalDetail | null;
};

/**
 * Transparency UI: retrieved chunks tied to one citation, with optional jump to document detail.
 */
export function CitationRetrievalDialog({ open, onOpenChange, detail }: Props) {
  if (!detail) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Retrieved passages</DialogTitle>
            <DialogDescription>No retrieval detail is available for this citation.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  const docPath = detail.document_detail_path?.trim();
  const hasChunks = (detail.chunks?.length ?? 0) > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 border-border/80 bg-card/95 p-0 backdrop-blur-md sm:max-w-lg">
        <DialogHeader className="space-y-1 border-b border-border/60 px-5 py-4 text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-medium tracking-tight">
            <FileSearch className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            Retrieved passages
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            Chunks from the retriever that support this citation. Same data the assistant was grounded on for this
            turn (not stored in long-term memory).
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Source</p>
          <p className="mt-1 text-sm text-foreground break-words">{detail.source_ref || "—"}</p>
          {detail.chunk_count != null ? (
            <p className="mt-2 text-xs text-muted-foreground">{detail.chunk_count} matching chunk(s)</p>
          ) : null}
        </div>

        <ScrollArea className="max-h-[min(55vh,22rem)] border-y border-border/50">
          <div className="space-y-3 px-5 py-3">
            {!hasChunks ? (
              <p className="text-sm text-muted-foreground">No chunk-level matches were recorded for this citation.</p>
            ) : (
              detail.chunks.map((ch, i) => (
                <div
                  key={`${ch.evidence_id || "ev"}-${i}`}
                  className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5 text-xs leading-relaxed text-foreground"
                >
                  {ch.text ? <p className="whitespace-pre-wrap break-words">{ch.text}</p> : null}
                  {ch.source_ref ? (
                    <p className="mt-2 text-[10px] text-muted-foreground font-mono break-all">{ch.source_ref}</p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </ScrollArea>

        <DialogFooter className="flex flex-col gap-2 border-t border-border/60 px-5 py-4 sm:flex-row sm:justify-end">
          {docPath ? (
            <Button asChild variant="default" size="sm" className="w-full sm:w-auto">
              <Link to={docPath}>Open document</Link>
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
