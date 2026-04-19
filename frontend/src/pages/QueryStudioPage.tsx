import { useState, useEffect, useCallback } from "react";
import { useFirstVisitHint } from "@/hooks/useFirstVisitHint";
import { useSearchParams, useNavigate } from "react-router-dom";
import { queryService } from "@/services/queryService";
import type { QueryResponse, QueryOptions } from "@/types";
import { EvidenceCard } from "@/components/shared/EvidenceCard";
import { ContradictionClusterCard } from "@/components/shared/ContradictionClusterCard";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  Search, Zap, ChevronDown, ChevronUp, ThumbsUp, ThumbsDown, AlertTriangle,
  Users, MessageSquare, CheckCircle, Clock,
} from "lucide-react";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { useToast } from "@/hooks/use-toast";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";
import { AssistantPhaseIndicator } from "@/components/shared/AssistantPhaseIndicator";
import { CitationRetrievalDialog } from "@/components/shared/CitationRetrievalDialog";
import { streamCoreQueryAsk } from "@/services/assistantProgressStream";
import type { CitationRetrievalDetail } from "@/types";

const ACTION_CONFIG = {
  answer: { label: "Answer", color: "bg-confidence-high-bg text-confidence-high border-confidence-high/30" },
  clarify: { label: "Clarification", color: "bg-confidence-med-bg text-confidence-med border-confidence-med/30" },
  defer: { label: "Deferred", color: "bg-muted text-muted-foreground border-border" },
  escalate: { label: "Escalated", color: "bg-confidence-low-bg text-confidence-low border-confidence-low/30" },
};

function QueryComposer({
  onSubmit,
  loading,
  loadingPhase,
  kbs,
  initialKbIds,
  lockedKbScope,
}: {
  onSubmit: (q: string, opts: QueryOptions) => void;
  loading: boolean;
  loadingPhase: string | null;
  kbs: { kb_id: string; name: string }[];
  initialKbIds: string[];
  lockedKbScope: boolean;
}) {
  const [query, setQuery] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [tone, setTone] = useState<QueryOptions["tone"]>("expert");
  const [opposingViews, setOpposingViews] = useState(false);
  const [stepByStep, setStepByStep] = useState(false);
  const [selectedKBs, setSelectedKBs] = useState<string[]>(initialKbIds);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;
    onSubmit(query, { tone, opposing_views: opposingViews, step_by_step: stepByStep, scope_kb_ids: selectedKBs });
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border bg-card p-5 space-y-4">
      <div className="relative">
        <Search className="absolute left-4 top-4 h-5 w-5 text-muted-foreground" />
        <textarea
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            lockedKbScope
              ? "Ask a quick question about this selected desk..."
              : "Ask a question across your desks..."
          }
          className="w-full pl-12 pr-4 py-3.5 rounded-lg bg-muted border-0 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring transition-shadow min-h-[80px]"
          rows={3}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit(e as any); }}
        />
        <p className="absolute bottom-3 right-3 text-xs text-muted-foreground">⌘↵ to submit</p>
      </div>

      {/* Options toggle */}
      <div>
        <button type="button" onClick={() => setShowOptions((v) => !v)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          {showOptions ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          Advanced options
        </button>
        {showOptions && (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-muted/50">
            {/* Tone */}
            <div>
              <p className="text-xs font-medium mb-2 text-muted-foreground">Response depth</p>
              <div className="flex gap-2">
                {(["beginner", "concise", "expert"] as const).map((t) => (
                  <button key={t} type="button" onClick={() => setTone(t)}
                    className={cn("px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors capitalize",
                      tone === t ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground hover:bg-muted"
                    )}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {/* Toggles */}
            <div className="space-y-2">
              {[
                { label: "Include opposing views", value: opposingViews, set: setOpposingViews },
                { label: "Step-by-step reasoning", value: stepByStep, set: setStepByStep },
              ].map(({ label, value, set }) => (
                <label key={label} className="flex items-center gap-2 cursor-pointer">
                  <div onClick={() => set(!value)} className={cn("w-8 h-4.5 rounded-full relative transition-colors cursor-pointer", value ? "bg-primary" : "bg-muted-foreground/30")} style={{ height: "1.125rem" }}>
                    <div className={cn("absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform", value ? "translate-x-4" : "translate-x-0.5")} />
                  </div>
                  <span className="text-xs text-muted-foreground">{label}</span>
                </label>
              ))}
            </div>
            {/* KB Scope */}
            <div className="sm:col-span-2">
              <p className="text-xs font-medium mb-2 text-muted-foreground">
                {lockedKbScope ? "Desk scope is locked from the desk you selected." : "Scope to desks (leave empty for all)"}
              </p>
              <div className="flex flex-wrap gap-2">
                {kbs.map((kb) => (
                  <button key={kb.kb_id} type="button"
                    onClick={() => {
                      if (lockedKbScope) return;
                      setSelectedKBs((prev) => prev.includes(kb.kb_id) ? prev.filter((id) => id !== kb.kb_id) : [...prev, kb.kb_id]);
                    }}
                    className={cn("text-xs px-2.5 py-1 rounded-full border transition-colors",
                      selectedKBs.includes(kb.kb_id) ? "bg-primary/10 text-primary border-primary/40" : "border-border text-muted-foreground hover:bg-muted"
                    )}
                    disabled={lockedKbScope}
                  >
                    {kb.name.split(" ").slice(0, 3).join(" ")}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <AssistantPhaseIndicator message={loadingPhase} className="mt-1" />
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Searching across {selectedKBs.length || kbs.length} desk{(selectedKBs.length || kbs.length) !== 1 ? "s" : ""}
        </p>
        <Button type="submit" disabled={!query.trim() || loading} className="gap-2 min-w-[120px]">
          {loading ? <><div className="h-4 w-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground animate-spin" />Thinking...</> : <><Zap className="h-4 w-4" />Ask</>}
        </Button>
      </div>
    </form>
  );
}

function AnswerPanel({ response, onNavigateThread }: { response: QueryResponse; onNavigateThread: (id: string) => void }) {
  const { toast } = useToast();
  const actionConfig = ACTION_CONFIG[response.action];
  const [citationDialogOpen, setCitationDialogOpen] = useState(false);
  const [citationDialogDetail, setCitationDialogDetail] = useState<CitationRetrievalDetail | null>(null);
  const byCitationId = response.metadata.citation_retrieval?.by_citation_id;

  const openCitation = useCallback(
    (citationId: string) => {
      const detail = byCitationId?.[citationId] ?? null;
      setCitationDialogDetail(detail);
      setCitationDialogOpen(true);
    },
    [byCitationId],
  );

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Action badge + confidence */}
      {response.action === "escalate" && (
        <div className="flex items-center gap-3 p-4 rounded-lg border border-confidence-low/40 bg-confidence-low-bg">
          <AlertTriangle className="h-5 w-5 text-confidence-low shrink-0" />
          <div>
            <p className="text-sm font-medium text-confidence-low">Escalated for Human Review</p>
            <p className="text-xs text-muted-foreground mt-0.5">Low confidence — this answer requires expert validation before use.</p>
          </div>
        </div>
      )}

      {/* Answer */}
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <span className={cn("text-xs px-2.5 py-1 rounded-full border font-medium", actionConfig.color)}>
            {actionConfig.label}
          </span>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            {response.metadata.query_time_ms}ms · {response.metadata.model}
          </div>
        </div>
        <AssistantMarkdown
          content={response.answer}
          className="text-sm"
          enableCitationAnchors={Boolean(byCitationId && Object.keys(byCitationId).length)}
          onCitationAnchorClick={byCitationId ? openCitation : undefined}
        />
        <ConfidenceMeter confidence={response.confidence} size="md" />
      </div>

      <Tabs defaultValue="citations">
        <TabsList>
          <TabsTrigger value="citations">Citations ({response.citations.length})</TabsTrigger>
          <TabsTrigger value="contradictions">Conflicts ({response.evidence_bundle.contradictions.length})</TabsTrigger>
          <TabsTrigger value="validation">Validation</TabsTrigger>
          <TabsTrigger value="human">Expert Recs</TabsTrigger>
        </TabsList>

        <TabsContent value="citations" className="mt-4 space-y-3">
          {response.citations.map((c, i) => (
            <EvidenceCard
              key={c.citation_id}
              citation={c}
              rank={i + 1}
              retrievalDetail={byCitationId?.[c.citation_id] ?? null}
              onViewRetrieval={
                byCitationId?.[c.citation_id]
                  ? () => {
                      setCitationDialogDetail(byCitationId[c.citation_id] ?? null);
                      setCitationDialogOpen(true);
                    }
                  : undefined
              }
            />
          ))}
        </TabsContent>

        <TabsContent value="contradictions" className="mt-4 space-y-3">
          {response.evidence_bundle.contradictions.length === 0 ? (
            <div className="flex items-center gap-2 p-4 rounded-lg bg-confidence-high-bg text-confidence-high">
              <CheckCircle className="h-4 w-4" />
              <p className="text-sm font-medium">No significant contradictions detected</p>
            </div>
          ) : (
            response.evidence_bundle.contradictions.map((c) => (
              <ContradictionClusterCard key={c.cluster_id} cluster={c} onViewThread={onNavigateThread} />
            ))
          )}
        </TabsContent>

        <TabsContent value="validation" className="mt-4">
          <div className="rounded-xl border bg-card p-5 space-y-4">
            <h3 className="font-medium">Validation Summary</h3>
            <div className="grid grid-cols-3 gap-4 text-center">
              {[
                { label: "Accepted", value: response.validation_summary.accepted, color: "text-confidence-high" },
                { label: "Rejected", value: response.validation_summary.rejected, color: "text-confidence-low" },
                { label: "Pending", value: response.validation_summary.pending, color: "text-muted-foreground" },
              ].map((s) => (
                <div key={s.label}>
                  <p className={cn("text-2xl font-medium", s.color)}>{s.value}</p>
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="human" className="mt-4 space-y-3">
          {response.human_in_loop.map((rec, i) => (
            <div key={i} className="flex items-start gap-3 rounded-lg border bg-card p-4">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                {rec.type === "expert" ? <Users className="h-4 w-4 text-primary" /> : <MessageSquare className="h-4 w-4 text-primary" />}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">{rec.label}</p>
                <p className="text-xs text-muted-foreground">{rec.description}</p>
              </div>
              <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full",
                rec.urgency === "high" ? "bg-confidence-low-bg text-confidence-low" :
                rec.urgency === "medium" ? "bg-confidence-med-bg text-confidence-med" : "bg-muted text-muted-foreground"
              )}>{rec.urgency}</span>
            </div>
          ))}
        </TabsContent>
      </Tabs>

      {/* Feedback */}
      <div className="rounded-lg bg-muted/50 border border-border p-4 space-y-3">
        <p className="text-sm font-medium text-foreground">Rate this answer</p>
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((score) => (
            <button
              key={score}
              onClick={() => { queryService.submitFeedback(response.query_id, score); toast({ title: `Rated ${score}/5 — thank you!` }); }}
              className="w-9 h-9 rounded-lg border border-border bg-background hover:bg-primary/10 hover:border-primary/40 hover:text-primary text-sm font-medium transition-colors"
            >
              {score}
            </button>
          ))}
          <span className="text-xs text-muted-foreground ml-1">1 = not helpful · 5 = excellent</span>
        </div>
        <div className="flex items-center gap-3 pt-1 border-t border-border">
          <p className="text-sm text-muted-foreground flex-1 text-xs">Quick feedback:</p>
          <Button variant="outline" size="sm" onClick={() => { queryService.submitFeedback(response.query_id, 5); toast({ title: "Thanks for your feedback!" }); }} className="gap-1.5">
            <ThumbsUp className="h-4 w-4" /> Helpful
          </Button>
          <Button variant="outline" size="sm" onClick={() => { queryService.submitFeedback(response.query_id, 1); toast({ title: "Feedback noted", description: "We'll improve our answers." }); }} className="gap-1.5">
            <ThumbsDown className="h-4 w-4" /> Not helpful
          </Button>
        </div>
      </div>

      <CitationRetrievalDialog
        open={citationDialogOpen}
        onOpenChange={setCitationDialogOpen}
        detail={citationDialogDetail}
      />
    </div>
  );
}

export default function QueryStudioPage() {
  const { show: showStudioHint, dismiss: dismissStudioHint } = useFirstVisitHint("expertease.ui.hint.queryStudio.v1");
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kbOptions, setKbOptions] = useState<{ kb_id: string; name: string }[]>([]);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  const initialKb = searchParams.get("kb");
  const initialKbIds = initialKb ? [initialKb] : [];
  const lockedKbScope = initialKbIds.length > 0;

  const handleSubmit = async (query: string, opts: QueryOptions) => {
    setLoading(true);
    setLoadingPhase(null);
    setError(null);
    setResponse(null);
    try {
      const res = await streamCoreQueryAsk(
        {
          query,
          options: { ...opts, assistant_mode: "core-rag" },
          tenant_id: opts.tenant_id,
        },
        (ev) => setLoadingPhase(ev.message),
      );
      setResponse(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed.");
    } finally {
      setLoading(false);
      setLoadingPhase(null);
    }
  };

  useEffect(() => {
    knowledgebaseService
      .list()
      .then((kbs) => setKbOptions(kbs.map((kb) => ({ kb_id: kb.kb_id, name: kb.name }))))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load desk scope options."));

    if (initialQuery) {
      void handleSubmit(initialQuery, {
        tone: "expert",
        opposing_views: false,
        step_by_step: false,
        scope_kb_ids: initialKbIds.length > 0 ? initialKbIds : undefined,
      });
    }
  }, []);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-medium text-foreground">Query Studio</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Ask questions across your desks with evidence-first, cited answers.
        </p>
        {showStudioHint ? (
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
            <span>
              Narrow to one desk for focused answers, or leave scope open—then press{" "}
              <kbd className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] font-mono">⌘</kbd>
              +
              <kbd className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] font-mono">↵</kbd>{" "}
              to submit.
            </span>
            <button
              type="button"
              onClick={dismissStudioHint}
              className="text-xs font-medium text-primary shrink-0 self-end sm:self-auto hover:underline"
            >
              Got it
            </button>
          </div>
        ) : null}
      </div>
      <QueryComposer
        onSubmit={handleSubmit}
        loading={loading}
        loadingPhase={loading ? (loadingPhase ?? "Working") : null}
        kbs={kbOptions}
        initialKbIds={initialKbIds}
        lockedKbScope={lockedKbScope}
      />
      {error && <p className="text-sm text-confidence-low">{error}</p>}
      {loading && (
        <div className="rounded-xl border bg-card p-8 flex flex-col items-center gap-4">
          <div className="relative">
            <div className="w-16 h-16 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
            <Zap className="absolute inset-0 m-auto h-6 w-6 text-primary" />
          </div>
          <p className="text-sm font-medium text-foreground">Searching desks...</p>
          <p className="text-xs text-muted-foreground">Retrieving evidence, validating claims, checking for contradictions</p>
        </div>
      )}
      {response && !loading && (
        <AnswerPanel response={response} onNavigateThread={(id) => navigate(`/community/${id}`)} />
      )}
      {!response && !loading && (
        <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          {lockedKbScope
            ? "This quick query is locked to the desk you selected from the reader feed."
            : "Choose scope and ask a focused question to generate an evidence-first answer."}
        </div>
      )}
    </div>
  );
}
