import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Compass, Database, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { queryService } from "@/services/queryService";
import { threadService } from "@/services/threadService";
import type { Knowledgebase, Thread } from "@/types";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";

type GuideMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const SESSION_KEY = "xpert_author_guide_session";
const LEGACY_SESSION_KEY = "expertease_author_guide_session";

function getSessionId(): string {
  const existing = sessionStorage.getItem(SESSION_KEY) || sessionStorage.getItem(LEGACY_SESSION_KEY);
  if (existing) {
    sessionStorage.setItem(SESSION_KEY, existing);
    try {
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
    } catch {
      // ignore
    }
    return existing;
  }
  const created = `author-guide-${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem(SESSION_KEY, created);
  return created;
}

export default function AuthorAssistantPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [messages, setMessages] = useState<GuideMessage[]>([]);
  const [query, setQuery] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [suggestedKbIds, setSuggestedKbIds] = useState<string[]>([]);
  const [suggestedThreadIds, setSuggestedThreadIds] = useState<string[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const kbMap = useMemo(() => new Map(kbs.map((kb) => [kb.kb_id, kb])), [kbs]);
  const threadMap = useMemo(() => new Map(threads.map((thread) => [thread.thread_id, thread])), [threads]);

  useEffect(() => {
    setSessionId(getSessionId());
    knowledgebaseService.list().then(setKbs).catch(() => setKbs([]));
    threadService.list().then(setThreads).catch(() => setThreads([]));
  }, []);

  const submit = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) {
      return;
    }
    setLoading(true);
    setError(null);
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: trimmed }]);
    setQuery("");
    try {
      const result = await queryService.askAuthorGuide(trimmed, sessionId || getSessionId());
      if (result.session_id) {
        sessionStorage.setItem(SESSION_KEY, result.session_id);
        setSessionId(result.session_id);
      }
      setSuggestedKbIds(result.suggested_kb_ids ?? []);
      setSuggestedThreadIds(result.suggested_thread_ids ?? []);
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "assistant", content: result.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publisher assistant unavailable.");
    } finally {
      setLoading(false);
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

  const suggestedKbs = suggestedKbIds.map((id) => kbMap.get(id)).filter(Boolean) as Knowledgebase[];
  const suggestedThreads = suggestedThreadIds.map((id) => threadMap.get(id)).filter(Boolean) as Thread[];

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <button
        onClick={() => navigate("/home")}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dashboard
      </button>

      <div className="rounded-2xl border bg-card p-6 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-medium">Publisher assistant</h1>
            <p className="text-sm text-muted-foreground">
              Personalized operations assistant for your desks, discussions, trust queue, and platform rules. This is
              separate from desk chat and Query Studio.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {messages.length === 0 && (
          <div className="rounded-xl border bg-card p-6 space-y-4">
            <p className="text-sm text-muted-foreground">
              Ask what needs attention, which desks are slipping in trust, what discussions are active around your work, or
              how publisher-side platform rules work.
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                "What needs my attention today?",
                "Which of my desks are most active?",
                "Summarize open discussions around my work.",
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
          <div className="flex justify-start">
            <div className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground animate-pulse">Thinking...</div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {(suggestedKbs.length > 0 || suggestedThreads.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h2 className="font-medium">Relevant desks</h2>
            {suggestedKbs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No desk suggestions yet.</p>
            ) : (
              suggestedKbs.map((kb) => (
                <button
                  key={kb.kb_id}
                  onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                  className="w-full rounded-lg border bg-background p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
                >
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
                    <Database className="h-3.5 w-3.5" />
                    Desk
                  </div>
                  <p className="font-medium">{kb.name}</p>
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{kb.description}</p>
                </button>
              ))
            )}
          </div>
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h2 className="font-medium">Active Discussions</h2>
            {suggestedThreads.length === 0 ? (
              <p className="text-sm text-muted-foreground">No discussion suggestions yet.</p>
            ) : (
              suggestedThreads.map((thread) => (
                <button
                  key={thread.thread_id}
                  onClick={() => navigate(`/community/${thread.thread_id}`)}
                  className="w-full rounded-lg border bg-background p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
                >
                  <p className="font-medium">{thread.title}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {thread.status} · {thread.message_count} messages
                  </p>
                </button>
              ))
            )}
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
            placeholder="Ask the publisher assistant..."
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
