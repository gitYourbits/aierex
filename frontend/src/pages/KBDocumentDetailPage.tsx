import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { authService } from "@/services/authService";
import type { KBDocumentDetail } from "@/types";
import { Button } from "@/components/ui/button";
import { SkeletonList } from "@/components/shared/StateComponents";
import { ArrowLeft, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

function prettifyExtractedText(raw: string): string[] {
  const src = String(raw || "").replace(/\r\n/g, "\n").trim();
  if (!src) return [];
  const lines = src.split("\n").map((line) => line.trim()).filter(Boolean);
  const out: string[] = [];
  let buf: string[] = [];
  const flush = () => {
    if (!buf.length) return;
    out.push(buf.join(" ").replace(/\s{2,}/g, " ").trim());
    buf = [];
  };
  for (const line of lines) {
    const looksHeading = /^[A-Z0-9\s\-()'".,:/&]{4,}$/.test(line) && line.length <= 120;
    const looksSectionStart = /^(section|article|clause|whereas|recitals?)\b/i.test(line);
    if (looksHeading || looksSectionStart) {
      flush();
      out.push(line);
      continue;
    }
    buf.push(line.replace(/^[\-*]\s+/, ""));
    const endsSentence = /[.!?;:"]$/.test(line);
    const longEnough = buf.join(" ").length >= 180;
    if (endsSentence || longEnough) flush();
  }
  flush();
  return out.filter(Boolean);
}

export default function KBDocumentDetailPage() {
  const { kb_id, doc_id } = useParams<{ kb_id: string; doc_id: string }>();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<KBDocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const user = authService.getCurrentUser();
  const backHref = useMemo(() => {
    if (!kb_id) return "/knowledgebases";
    const ownerId = String(detail?.kb?.owner_id ?? "").trim();
    const uid = String(user?.user_id ?? "").trim();
    const isOwner = Boolean(ownerId && uid && ownerId === uid);
    const role = user?.role === "expert" ? "author" : user?.role;
    if (isOwner && (role === "author" || role === "admin")) {
      return `/knowledgebases/${kb_id}/manage`;
    }
    return `/knowledgebases/${kb_id}`;
  }, [kb_id, detail?.kb?.owner_id, user?.user_id, user?.role]);

  useEffect(() => {
    if (!kb_id || !doc_id) {
      setError("Missing desk or document.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    knowledgebaseService
      .getDocument(kb_id, doc_id)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDetail(null);
          setError(err instanceof Error ? err.message : "Failed to load document.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kb_id, doc_id]);

  const body = (detail?.extracted_text || "").trim();
  const prettyParagraphs = useMemo(() => prettifyExtractedText(body), [body]);

  if (!kb_id || !doc_id) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <p className="text-sm text-destructive">Invalid document link.</p>
        <Button variant="outline" className="mt-4" onClick={() => navigate("/knowledgebases")}>
          Desks
        </Button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
        <SkeletonList count={4} />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        <p className="text-sm text-destructive" role="alert">
          {error || "Document not found."}
        </p>
        <Button variant="outline" asChild>
          <Link to={backHref}>Back to desk</Link>
        </Button>
      </div>
    );
  }

  const kb = detail.kb;
  const snippet = (detail.summary || detail.description || "").trim();
  const metaParts = [
    (detail.file_type ?? "file").toUpperCase(),
    `${Math.max(1, detail.file_size_kb)} KB`,
    detail.page_count ? `${detail.page_count} pages` : null,
    detail.status,
  ].filter(Boolean);

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="gap-1.5 -ml-2" asChild>
          <Link to={backHref}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-5 md:p-6 shadow-sm space-y-4">
        <div className="flex gap-3 items-start">
          <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <FileText className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg md:text-xl font-semibold text-foreground leading-snug">{detail.title}</h1>
            <p className="text-xs text-muted-foreground mt-1">{metaParts.join(" · ")}</p>
            {snippet ? (
              <p className="text-sm text-muted-foreground mt-3 leading-relaxed border-l-2 border-primary/30 pl-3">
                {snippet}
              </p>
            ) : null}
          </div>
        </div>

        <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm space-y-1">
          <p>
            <span className="text-muted-foreground">Desk: </span>
            <Link to={`/knowledgebases/${kb.kb_id}`} className="font-medium text-foreground hover:underline">
              {kb.name || kb.kb_id}
            </Link>
          </p>
          <p>
            <span className="text-muted-foreground">Publisher: </span>
            <span className="font-medium text-foreground">{kb.owner_name || "—"}</span>
            {kb.domain ? <span className="text-muted-foreground"> · {kb.domain}</span> : null}
          </p>
        </div>
      </div>

      <section className="rounded-xl border bg-card overflow-hidden" aria-labelledby="doc-content-heading">
        <div className="px-4 py-3 border-b bg-muted/20">
          <h2 id="doc-content-heading" className="text-sm font-medium text-foreground">
            Document content
          </h2>
          {detail.index_warning ? (
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">{detail.index_warning}</p>
          ) : null}
        </div>
        <div
          className={cn(
            "px-5 py-5 md:px-7 md:py-6 text-[13px] text-foreground leading-[1.6] max-h-[min(74vh,56rem)] overflow-y-auto",
            "break-words",
          )}
        >
          {prettyParagraphs.length > 0 ? (
            <div className="space-y-3">
              {prettyParagraphs.map((paragraph, idx) => (
                <p key={`${idx}-${paragraph.slice(0, 24)}`} className="text-foreground/95 indent-4">
                  {paragraph}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">
              No extractable text is available for this file yet. If indexing is still running, try again shortly.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
