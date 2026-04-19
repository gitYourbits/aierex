import { useEffect, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { threadService } from "@/services/threadService";
import type { Thread, ThreadMessage } from "@/types";
import { ThreadStatusPill } from "@/components/shared/ThreadStatusPill";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Button } from "@/components/ui/button";
import { SkeletonList } from "@/components/shared/StateComponents";
import { cn } from "@/lib/utils";
import { ArrowLeft, CheckCircle, XCircle, GitMerge, ThumbsUp, Send, Bot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { AssistantMarkdown } from "@/components/shared/AssistantMarkdown";
import { AvatarOrInitial } from "@/components/shared/AvatarOrInitial";

type DiscussionLocationState = { discussionBack?: string };

export default function ThreadDetailPage() {
  const { thread_id } = useParams<{ thread_id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const discussionBack = (location.state as DiscussionLocationState | null)?.discussionBack ?? "/community";
  const backLabel =
    discussionBack === "/home"
      ? "Home feed"
      : discussionBack === "/threads"
        ? "Experience desks"
        : discussionBack === "/discussions"
          ? "Publisher discussions"
          : "Community";
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState("");
  const [showResolve, setShowResolve] = useState(false);
  const [newMessage, setNewMessage] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    if (!thread_id) return;
    Promise.all([threadService.getById(thread_id), threadService.getMessages(thread_id)])
      .then(([t, msgs]) => {
        setThread(t ?? null);
        setMessages(msgs);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load thread."))
      .finally(() => setLoading(false));
  }, [thread_id]);

  const handleResolve = async () => {
    if (!thread_id || !resolveNote.trim()) return;
    try {
      const updated = await threadService.resolveThread(thread_id, resolveNote);
      setThread(updated);
      setShowResolve(false);
      toast({ title: "Thread resolved", description: "Resolution note saved." });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resolve thread.");
    }
  };

  const handlePostMessage = async () => {
    if (!thread_id || !newMessage.trim() || posting) return;
    setPosting(true);
    try {
      await threadService.postMessage(thread_id, newMessage);
      const refreshed = await threadService.getMessages(thread_id);
      setMessages(refreshed);
      setNewMessage("");
      toast({ title: "Message posted" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post message.");
    } finally {
      setPosting(false);
    }
  };

  if (loading) return <div className="p-6"><SkeletonList count={4} /></div>;
  if (error) return <div className="p-6 text-confidence-low">{error}</div>;
  if (!thread) return <div className="p-6 text-muted-foreground">Thread not found.</div>;
  const canResolve = Boolean(thread.can_resolve);

  const src = String(thread.discussion_source ?? "community");

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <button
        type="button"
        onClick={() => navigate(discussionBack)}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to {backLabel}
      </button>

      <div className="rounded-xl border border-border bg-card p-5 md:p-6 space-y-4 shadow-sm">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {src === "idea_post" ? (
                <Badge variant="secondary" className="text-[10px] font-medium">
                  Thread post
                </Badge>
              ) : null}
              {(thread.kb_ids ?? []).length > 0 ? (
                <Badge variant="outline" className="text-[10px] font-medium">
                  KB-linked
                </Badge>
              ) : null}
            </div>
            <h1 className="text-xl font-medium leading-snug text-foreground">{thread.title}</h1>
          </div>
          <ThreadStatusPill status={thread.status} />
        </div>
        <div className="flex gap-2 flex-wrap">
          {thread.tags.map((tag) => (
            <span
              key={tag}
              className="text-xs border border-border bg-muted/50 text-muted-foreground px-2.5 py-0.5 rounded-full"
            >
              {tag}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span>{thread.participant_count} participants</span>
          <span>{thread.message_count} messages</span>
          <span className="text-confidence-high flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{thread.validation_count}</span>
          <span className="text-confidence-low flex items-center gap-1"><XCircle className="h-3.5 w-3.5" />{thread.rejection_count}</span>
        </div>
        {(thread.metadata.references?.assistant_context ?? "").trim() ? (
          <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Where this discussion started</p>
            <AssistantMarkdown
              content={(thread.metadata.references?.assistant_context ?? "").trim()}
              className="text-sm leading-relaxed [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-1.5 [&_blockquote]:my-2"
            />
          </div>
        ) : null}
        {thread.status === "resolved" && thread.resolution_note?.trim() ? (
          <div className="rounded-lg border border-border bg-confidence-high-bg/40 p-4 space-y-2 text-sm text-foreground">
            <p className="leading-relaxed">
              {thread.resolution_closed_by_name?.trim() ? (
                <>
                  This discussion was closed by{" "}
                  {thread.resolution_closed_by_role === "publisher" ? "the publisher" : "the user"}{" "}
                  <span className="font-medium">{thread.resolution_closed_by_name.trim()}</span>
                  {thread.resolution_closed_at ? (
                    <>
                      {" "}
                      on{" "}
                      <time dateTime={thread.resolution_closed_at}>
                        {new Date(thread.resolution_closed_at).toLocaleString()}
                      </time>
                    </>
                  ) : null}{" "}
                  with the following remark:
                </>
              ) : (
                <>
                  This discussion was closed
                  {thread.resolution_closed_at ? (
                    <>
                      {" "}
                      on{" "}
                      <time dateTime={thread.resolution_closed_at}>
                        {new Date(thread.resolution_closed_at).toLocaleString()}
                      </time>
                    </>
                  ) : null}{" "}
                  with the following remark:
                </>
              )}
            </p>
            <p className="text-foreground/95 whitespace-pre-wrap break-words border-l-2 border-confidence-high pl-3">
              {thread.resolution_note.trim()}
            </p>
          </div>
        ) : null}
        {thread.linked_claims.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Linked claims</p>
            {thread.linked_claims.map((claim, i) => (
              <div key={i} className="text-sm text-foreground bg-muted/50 px-3 py-2 rounded-lg">{claim}</div>
            ))}
          </div>
        )}
        {thread.metadata.references && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">References</p>
            <div className="text-xs text-muted-foreground bg-muted/40 px-3 py-2 rounded-lg">
              {thread.metadata.references.chat_id && <div>Chat: {thread.metadata.references.chat_id}</div>}
              {thread.metadata.references.chat_message_id && <div>Message: {thread.metadata.references.chat_message_id}</div>}
              {thread.metadata.references.kb_author_id && <div>Author: {thread.metadata.references.kb_author_id}</div>}
              {(thread.metadata.references.referenced_doc_ids ?? []).length > 0 && (
                <div>Docs: {thread.metadata.references.referenced_doc_ids?.join(", ")}</div>
              )}
              {thread.metadata.references.reference_note && <div>Note: {thread.metadata.references.reference_note}</div>}
            </div>
          </div>
        )}
        {thread.status !== "resolved" && canResolve && (
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowResolve((v) => !v)}>
              <GitMerge className="h-4 w-4" />Resolve
            </Button>
          </div>
        )}
        {showResolve && (
          <div className="space-y-2 animate-fade-in">
            <textarea value={resolveNote} onChange={(e) => setResolveNote(e.target.value)}
              placeholder="Closing remark (required)" rows={3}
              className="w-full p-3 rounded-lg bg-muted border-0 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring" />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleResolve} disabled={!resolveNote.trim()}>Save Resolution</Button>
              <Button size="sm" variant="outline" onClick={() => setShowResolve(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </div>

      {/* Messages */}
      <div className="space-y-3">
        <h2 className="font-medium text-foreground">Discussion ({messages.length})</h2>
        {messages.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">No messages yet. Start the discussion.</div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.message_id}
              className={cn(
                "rounded-xl border border-border bg-card p-4 space-y-2 shadow-sm",
                msg.message_type === "validation" && "border-l-4",
                msg.validation?.accepted ? "border-l-confidence-high" : msg.validation?.accepted === false ? "border-l-confidence-low" : "",
              )}
            >
              <div className="flex items-center gap-2 flex-wrap">
                {msg.author_id === "assistant-xpert" || msg.author_id === "assistant-expertease" ? (
                  <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center" title="In-discussion assistant (Xpert)">
                    <Bot className="h-3.5 w-3.5" aria-hidden />
                  </div>
                ) : (
                  <AvatarOrInitial
                    imageUrl={msg.author_avatar_url}
                    name={msg.author_name || "?"}
                    className="h-6 w-6 shrink-0"
                  />
                )}
                <span className="text-sm font-medium">{msg.author_name}</span>
                <TrustBadge tier={msg.author_trust} size="sm" />
                {msg.message_type === "validation" && (
                  <span className={cn("text-xs font-medium flex items-center gap-1", msg.validation?.accepted ? "text-confidence-high" : "text-confidence-low")}>
                    {msg.validation?.accepted ? <CheckCircle className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {msg.validation?.accepted ? "Accepted" : "Rejected"}
                  </span>
                )}
                <span className="text-xs text-muted-foreground ml-auto">{new Date(msg.created_at).toLocaleString()}</span>
              </div>
              {msg.author_id === "assistant-xpert" || msg.author_id === "assistant-expertease" ? (
                <AssistantMarkdown content={msg.content} className="text-sm" />
              ) : (
                <p className="text-sm text-foreground leading-relaxed whitespace-pre-line break-words">{msg.content}</p>
              )}
              {msg.validation?.reason && <p className="text-xs text-muted-foreground italic">Reason: {msg.validation.reason}</p>}
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <ThumbsUp className="h-3 w-3" />{msg.upvotes}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Reply composer */}
      {thread.status !== "resolved" && thread.status !== "closed" && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-sm">
          <h3 className="text-sm font-medium text-foreground">Add to discussion</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Mention <code className="text-foreground bg-muted px-1 rounded">@xpert</code> in your message for the in-discussion
            assistant. It uses this thread, linked KBs/docs when present, and recent messages.
          </p>
          <textarea
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="Share evidence, reasoning, or validation notes..."
            rows={3}
            className="w-full p-3 rounded-lg bg-muted border-0 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handlePostMessage(); }}
          />
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">⌘↵ to post</p>
            <Button size="sm" onClick={handlePostMessage} disabled={!newMessage.trim() || posting} className="gap-1.5">
              {posting ? (
                <div className="h-3.5 w-3.5 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Post Message
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
