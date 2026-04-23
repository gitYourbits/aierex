import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { streamReaderGuideAsk } from "@/services/assistantProgressStream";
import { AssistantPhaseIndicator } from "@/components/shared/AssistantPhaseIndicator";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Knowledgebase } from "@/types";
import { ArrowLeft, Sparkles, Database, Send } from "lucide-react";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";
import { PLATFORM_NAME } from "@/constants/branding";

type GuideMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const SESSION_KEY = "xpert_platform_assistant_session";
const LEGACY_SESSION_KEYS = ["expertease_platform_assistant_session", "expertease_reader_guide_session"] as const;

function getSessionId(): string {
  const legacy =
    LEGACY_SESSION_KEYS.map((k) => sessionStorage.getItem(k)).find(Boolean) || null;
  const existing = sessionStorage.getItem(SESSION_KEY) || legacy;
  if (existing) {
    sessionStorage.setItem(SESSION_KEY, existing);
    for (const k of LEGACY_SESSION_KEYS) {
      try {
        sessionStorage.removeItem(k);
      } catch {
        // ignore
      }
    }
    return existing;
  }
  const created = `platform-assistant-${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem(SESSION_KEY, created);
  return created;
}

export default function ReaderAssistantPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [messages, setMessages] = useState<GuideMessage[]>([]);
  const [query, setQuery] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const kbMap = useMemo(() => new Map(kbs.map((kb) => [kb.kb_id, kb])), [kbs]);

  useEffect(() => {
    setSessionId(getSessionId());
    knowledgebaseService.list().then(setKbs).catch(() => setKbs([]));
  }, []);

  const submit = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) {
      return;
    }
    setLoading(true);
    setLoadingPhase(null);
    setError(null);
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: trimmed }]);
    setQuery("");
    try {
      const result = await streamReaderGuideAsk(
        { query: trimmed, session_id: sessionId || getSessionId() },
        (ev) => setLoadingPhase(ev.message),
      );
      const sid = typeof result.session_id === "string" ? result.session_id : "";
      if (sid) {
        sessionStorage.setItem(SESSION_KEY, sid);
        setSessionId(sid);
      }
      const answer = typeof result.answer === "string" ? result.answer : "";
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "assistant", content: answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Platform assistant unavailable.");
    } finally {
      setLoading(false);
      setLoadingPhase(null);
    }
  };

  useEffect(() => {
    const initialQuery = searchParams.get("q");
    if (initialQuery && messages.length === 0) {
      void submit(initialQuery);
      const next = new URLSearchParams(searchParams);
      next.delete("q");
      setSearchParams(next, { replace: true });
    }
  }, [messages.length, searchParams, setSearchParams]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const suggestedKbs = kbs.slice(0, 3);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <button
        onClick={() => navigate("/home")}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to feed
      </button>

      <div className="rounded-2xl border bg-card p-6 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-medium text-foreground">Platform assistant</h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Personalized help for {PLATFORM_NAME}—your subscriptions, activity, and (if you publish) your desks and
              discussions. This chat is <span className="text-foreground font-medium">not</span> document-grounded RAG;
              open a desk and use <span className="text-foreground font-medium">desk chat</span> for cited answers from
              specific content. Session is temporary per browser tab.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {messages.length === 0 && (
          <div className="rounded-xl border bg-card p-6 space-y-4">
            <p className="text-sm text-muted-foreground">
              Ask how the product works, what to do next as a reader or publisher, or how your feed and discussions fit
              together.
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                `What should I do next on ${PLATFORM_NAME} given my activity?`,
                "How do experience desks differ from desk chat?",
                "I'm a publisher—what should I check today?",
              ].map((prompt) => (
                <Button key={prompt} variant="outline" size="sm" onClick={() => void submit(prompt)}>
                  {prompt}
                </Button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message) => (
          <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={cn(
                "max-w-[85%] rounded-2xl border p-4",
                message.role === "assistant" ? "bg-card whitespace-normal" : "bg-muted whitespace-pre-wrap",
              )}
            >
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">{message.role}</p>
              {message.role === "assistant" ? (
                <AssistantMarkdown content={message.content} className="text-sm" />
              ) : (
                <p className="text-sm leading-6 whitespace-pre-wrap break-words">{message.content}</p>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start max-w-[85%] px-1">
            <AssistantPhaseIndicator message={loadingPhase ?? "Working"} />
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {suggestedKbs.length > 0 && (
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <h2 className="font-medium">Jump into a desk</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {suggestedKbs.map((kb) => (
              <button
                key={kb.kb_id}
                onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                className="rounded-lg border bg-background p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
                  <Database className="h-3.5 w-3.5" />
                  Desk
                </div>
                <p className="font-medium">{kbMap.get(kb.kb_id)?.name ?? kb.name}</p>
                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{kb.description}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-confidence-low">{error}</p>}

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void submit(query);
        }}
        className="rounded-xl border bg-card p-4"
      >
        <div className="flex gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Stuck somewhere? Ask the platform assistant…"
          />
          <Button type="submit" disabled={!query.trim() || loading} className="gap-2">
            <Send className="h-4 w-4" />
            {loading ? "Thinking..." : "Ask"}
          </Button>
        </div>
      </form>
    </div>
  );
}
