import { useEffect, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Knowledgebase, KBDocument, KBIngestionEvent, LinkedAuthor, TrustSignal } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { ArrowLeft, Upload, FileText, Clock, User, CheckCircle, AlertCircle, Loader2, TrendingUp, TrendingDown, Plus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const docStatusConfig = {
  indexed: { icon: CheckCircle, color: "text-confidence-high", label: "Indexed" },
  indexing: { icon: Loader2, color: "text-confidence-med animate-spin", label: "Indexing" },
  failed: { icon: AlertCircle, color: "text-confidence-low", label: "Failed" },
  pending: { icon: Clock, color: "text-muted-foreground", label: "Pending" },
};

export default function KBDetailPage() {
  const { kb_id } = useParams<{ kb_id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const prefix = location.pathname.startsWith("/author") ? "/author" : "/reader";
  const { toast } = useToast();
  const [kb, setKb] = useState<Knowledgebase | null>(null);
  const [docs, setDocs] = useState<KBDocument[]>([]);
  const [events, setEvents] = useState<KBIngestionEvent[]>([]);
  const [authors, setAuthors] = useState<LinkedAuthor[]>([]);
  const [signals, setSignals] = useState<TrustSignal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!kb_id) return;
    Promise.all([
      knowledgebaseService.getById(kb_id),
      knowledgebaseService.getDocuments(kb_id),
      knowledgebaseService.getIngestionHistory(kb_id),
      knowledgebaseService.getLinkedAuthors(kb_id),
      knowledgebaseService.getTrustSignals(kb_id),
    ])
      .then(([kb, docs, events, authors, signals]) => {
        setKb(kb ?? null);
        setDocs(docs);
        setEvents(events);
        setAuthors(authors);
        setSignals(signals);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load knowledgebase details."))
      .finally(() => setLoading(false));
  }, [kb_id]);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (!file || !kb_id) return;
    setUploading(true);
    try {
      const doc = await knowledgebaseService.uploadDocument(kb_id, file);
      setDocs((prev) => [doc, ...prev]);
      toast({ title: "Upload complete", description: `${doc.title} is indexed and ready.` });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload document.",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <div className="p-6"><SkeletonList count={4} /></div>;
  if (error) return <div className="p-6 text-confidence-low">{error}</div>;
  if (!kb) return <div className="p-6 text-muted-foreground">Knowledgebase not found.</div>;

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <button onClick={() => navigate(`${prefix}/knowledgebases`)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
          <ArrowLeft className="h-4 w-4" />
          Back to Knowledgebases
        </button>
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-foreground">{kb.name}</h1>
              <TrustBadge tier={kb.trust_tier} score={kb.trust_score} showScore />
            </div>
            <p className="text-sm text-muted-foreground mt-1">{kb.description}</p>
            <div className="flex gap-2 flex-wrap mt-2">
              {kb.tags.map((tag) => (
                <span key={tag} className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{tag}</span>
              ))}
            </div>
          </div>
          <Button className="gap-2" onClick={() => navigate(`${prefix}/query/studio?kb=${kb_id}`)}>
            <Upload className="h-4 w-4" />
            Query this KB
          </Button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Documents", value: kb.doc_count },
          { label: "Total Queries", value: kb.query_count.toLocaleString() },
          { label: "Trust Score", value: `${kb.trust_score}/100` },
          { label: "Domain", value: kb.domain },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="text-lg font-semibold mt-1">{s.value}</p>
          </div>
        ))}
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="documents">Documents ({docs.length})</TabsTrigger>
          <TabsTrigger value="ingestion">Ingestion Log</TabsTrigger>
          <TabsTrigger value="authors">Authors ({authors.length})</TabsTrigger>
          <TabsTrigger value="trust">Trust Signals</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4 mt-4">
          <div className="rounded-xl border bg-card p-5">
            <h3 className="font-semibold mb-3">Trust Score</h3>
            <ConfidenceMeter confidence={kb.trust_score / 100} size="lg" />
          </div>
          <div className="rounded-xl border bg-card p-5">
            <h3 className="font-semibold mb-1">About</h3>
            <p className="text-sm text-muted-foreground">{kb.description}</p>
            <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div><span className="text-muted-foreground">Owner:</span> <span className="font-medium">{kb.owner_name}</span></div>
              <div><span className="text-muted-foreground">Domain:</span> <span className="font-medium">{kb.domain}</span></div>
              <div><span className="text-muted-foreground">Created:</span> <span className="font-medium">{new Date(kb.created_at).toLocaleDateString()}</span></div>
              <div><span className="text-muted-foreground">Updated:</span> <span className="font-medium">{new Date(kb.updated_at).toLocaleDateString()}</span></div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="documents" className="mt-4 space-y-4">
          {/* Upload zone */}
          <div
            onDrop={handleDrop}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            className={cn(
              "border-2 border-dashed rounded-xl p-8 text-center transition-colors",
              dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
            )}
          >
            {uploading ? (
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="h-8 w-8 text-primary animate-spin" />
                <p className="text-sm font-medium">Uploading and indexing...</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium">Drag & drop files here</p>
                <p className="text-xs text-muted-foreground">Supports PDF, DOCX, TXT, CSV</p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {docs.map((doc) => {
              const StatusIcon = docStatusConfig[doc.status].icon;
              return (
                <div key={doc.doc_id} className="flex items-center gap-4 rounded-lg border bg-card p-4">
                  <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{doc.title}</p>
                    <p className="text-xs text-muted-foreground">{doc.file_type.toUpperCase()} · {doc.file_size_kb}KB{doc.page_count ? ` · ${doc.page_count} pages` : ""}</p>
                  </div>
                  {doc.tags.map((t) => (
                    <span key={t} className="hidden md:inline text-xs bg-muted px-2 py-0.5 rounded-full text-muted-foreground">{t}</span>
                  ))}
                  <div className={cn("flex items-center gap-1.5 text-xs font-medium shrink-0", docStatusConfig[doc.status].color)}>
                    <StatusIcon className={cn("h-4 w-4", doc.status === "indexing" && "animate-spin")} />
                    {docStatusConfig[doc.status].label}
                  </div>
                </div>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="ingestion" className="mt-4">
          <div className="rounded-xl border bg-card divide-y divide-border">
            {events.map((ev) => (
              <div key={ev.event_id} className="flex items-start gap-3 p-4">
                <div className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0", {
                  "bg-confidence-high": ev.event_type === "completed",
                  "bg-confidence-med": ev.event_type === "indexing",
                  "bg-confidence-low": ev.event_type === "failed",
                  "bg-primary": ev.event_type === "upload",
                })} />
                <div className="flex-1">
                  <p className="text-sm font-medium capitalize">{ev.event_type}</p>
                  <p className="text-xs text-muted-foreground">{ev.message}</p>
                </div>
                <p className="text-xs text-muted-foreground shrink-0">{new Date(ev.created_at).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="authors" className="mt-4">
          <div className="space-y-2">
            {authors.map((author) => (
              <div key={author.author_id} className="flex items-center gap-4 rounded-lg border bg-card p-4">
                <div className="w-9 h-9 rounded-full bg-gradient-primary flex items-center justify-center shrink-0">
                  <span className="text-sm font-bold text-white">{author.name[0]}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{author.name}</p>
                  <p className="text-xs text-muted-foreground">{author.domain} · {author.doc_count} docs</p>
                </div>
                <TrustBadge tier={author.trust_tier} score={author.trust_score} showScore size="sm" />
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="trust" className="mt-4">
          <div className="space-y-2">
            {signals.map((sig) => (
              <div key={sig.signal_id} className="flex items-start gap-4 rounded-lg border bg-card p-4">
                <div className={cn("w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold", sig.impact > 0 ? "bg-confidence-high-bg text-confidence-high" : "bg-confidence-low-bg text-confidence-low")}>
                  {sig.impact > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium">{sig.description}</p>
                  <p className="text-xs text-muted-foreground">{sig.actor_name} · {new Date(sig.created_at).toLocaleDateString()}</p>
                </div>
                <span className={cn("text-sm font-bold shrink-0", sig.impact > 0 ? "text-confidence-high" : "text-confidence-low")}>
                  {sig.impact > 0 ? "+" : ""}{Math.round(sig.impact * 100)}pts
                </span>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
