import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { authService } from "@/services/authService";
import { getOrCreateViewerFingerprint } from "@/utils/viewerFingerprint";
import { chatService } from "@/services/chatService";
import { subscriptionService } from "@/services/subscriptionService";
import { likesService } from "@/services/likesService";
import { savedService } from "@/services/savedService";
import type { ChatRoom, Knowledgebase, KBDocument, KBIngestionEvent, LinkedAuthor, TrustSignal } from "@/types";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ArrowLeft, Upload, FileText, Clock, CheckCircle, AlertCircle, Loader2, TrendingUp, TrendingDown, Plus, Heart, Bookmark, ThumbsUp, ThumbsDown, ChevronRight, Trash2, Info, MessageCircleMore } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { resolveMediaUrl } from "@/utils/mediaUrl";

/**
 * KB detail: one component, two views by URL.
 * - /knowledgebases/:kb_id        → Reader view (chats, subscribe, like, save). Used from Home feed, Likes, Saved, etc.
 * - /knowledgebases/:kb_id/manage → Publisher management view (documents, upload, ingestion). Used from publisher workspace → KBs.
 */
const docStatusConfig = {
  indexed: { icon: CheckCircle, color: "text-confidence-high", label: "Indexed" },
  indexing: { icon: Loader2, color: "text-confidence-med animate-spin", label: "Indexing" },
  failed: { icon: AlertCircle, color: "text-confidence-low", label: "Failed" },
  pending: { icon: Clock, color: "text-muted-foreground", label: "Pending" },
  /** Async ingestion: job enqueued, worker not finished */
  queued: { icon: Loader2, color: "text-confidence-med animate-spin", label: "Queued" },
  /** Worker picked up the job */
  processing: { icon: Loader2, color: "text-confidence-med animate-spin", label: "Processing" },
};

function docStatusAppearance(status: string | undefined) {
  const key = (status ?? "").trim().toLowerCase();
  return docStatusConfig[key] ?? docStatusConfig.pending;
}

/** List card blurb: PageIndex-backed summary/description from the documents API. */
function documentListSnippet(doc: KBDocument): string {
  const raw = (doc.summary || doc.description || "").trim();
  if (!raw) return "";
  return raw.length > 220 ? `${raw.slice(0, 217)}…` : raw;
}

function openConsultPrompt() {
  window.alert(
    "You can consult the publishers in-person if their work available on the platform isn't enough to get your answers. The feature is coming soon...",
  );
}

/** Document rows still waiting on async worker or in-flight indexing. */
const DOC_STATUS_NON_TERMINAL = new Set(["queued", "processing", "indexing", "pending"]);

export default function KBDetailPage() {
  const { kb_id } = useParams<{ kb_id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const isManageRoute = location.pathname.endsWith("/manage");
  const { toast } = useToast();
  const user = authService.getCurrentUser();
  const viewRecordedRef = useRef(false);

  const [kb, setKb] = useState<Knowledgebase | null>(null);
  const [docs, setDocs] = useState<KBDocument[]>([]);
  const [events, setEvents] = useState<KBIngestionEvent[]>([]);
  const [authors, setAuthors] = useState<LinkedAuthor[]>([]);
  const [signals, setSignals] = useState<TrustSignal[]>([]);
  const [kbChats, setKbChats] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadQueueCount, setUploadQueueCount] = useState(0);
  const [subscribed, setSubscribed] = useState(false);
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [isLiked, setIsLiked] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [creatingChat, setCreatingChat] = useState(false);
  const [voteBusy, setVoteBusy] = useState(false);
  const indexPollStallWarnedRef = useRef(false);
  /** Shown after a delay while `uploading` so long server-side OCR does not feel like a frozen UI. */
  const uploadSlowHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [uploadSlowHint, setUploadSlowHint] = useState(false);
  const thumbFileRef = useRef<HTMLInputElement>(null);
  const docFileRef = useRef<HTMLInputElement>(null);
  const [thumbBusy, setThumbBusy] = useState(false);
  const [unlistBusy, setUnlistBusy] = useState(false);
  const [docPendingDelete, setDocPendingDelete] = useState<KBDocument | null>(null);
  const [deleteDocBusy, setDeleteDocBusy] = useState(false);

  const normalizedRoleForPoll = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
  const isOwnerForPoll =
    kb && String(kb.owner_id ?? "").trim() !== "" && String(kb.owner_id ?? "").trim() === String(user.user_id ?? "").trim();
  const authorManageView = Boolean(
    kb_id && isManageRoute && (normalizedRoleForPoll === "admin" || (normalizedRoleForPoll === "author" && isOwnerForPoll)),
  );

  const needsDocIndexPoll = useMemo(
    () => authorManageView && Boolean(kb_id && docs.some((d) => DOC_STATUS_NON_TERMINAL.has(d.status))),
    [authorManageView, kb_id, docs],
  );

  useEffect(() => {
    viewRecordedRef.current = false;
    indexPollStallWarnedRef.current = false;
  }, [kb_id]);

  useEffect(() => {
    const clearTimer = () => {
      if (uploadSlowHintTimerRef.current !== null) {
        clearTimeout(uploadSlowHintTimerRef.current);
        uploadSlowHintTimerRef.current = null;
      }
    };
    if (!uploading) {
      clearTimer();
      setUploadSlowHint(false);
      return;
    }
    setUploadSlowHint(false);
    clearTimer();
    uploadSlowHintTimerRef.current = setTimeout(() => {
      setUploadSlowHint(true);
      uploadSlowHintTimerRef.current = null;
    }, 12000);
    return () => {
      clearTimer();
    };
  }, [uploading]);

  useEffect(() => {
    if (!needsDocIndexPoll || !kb_id) return;
    let cancelled = false;
    let pollCount = 0;
    const maxPolls = 80;
    const intervalMs = 2500;

    const tick = async () => {
      if (cancelled) return;
      pollCount += 1;
      try {
        const fresh = await knowledgebaseService.getDocuments(kb_id);
        if (cancelled) return;
        setDocs(fresh);
        const stillPending = fresh.some((d) => DOC_STATUS_NON_TERMINAL.has(d.status));
        if (!stillPending) {
          indexPollStallWarnedRef.current = false;
        }
        if (pollCount >= maxPolls && stillPending && !indexPollStallWarnedRef.current) {
          indexPollStallWarnedRef.current = true;
          toast({
            title: "Indexing still in progress",
            description:
              "Start the ingestion worker in a second terminal: python -m expertease.workers.ingestion_worker — see docs/local_end_to_end_runbook.md.",
            variant: "destructive",
          });
        }
      } catch {
        /* ignore transient errors while polling */
      }
    };

    void tick();
    const id = window.setInterval(tick, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [kb_id, needsDocIndexPoll, toast]);

  useEffect(() => {
    if (!kb_id) return;
    Promise.all([
      knowledgebaseService.getById(kb_id),
      knowledgebaseService.getDocuments(kb_id),
      knowledgebaseService.getLinkedAuthors(kb_id),
      knowledgebaseService.getTrustSignals(kb_id),
    ])
      .then(async ([kbData, docs, authors, signals]) => {
        const kbRes = kbData ?? null;
        setKb(kbRes);
        if (kbRes) {
          setIsLiked(Boolean(kbRes.is_liked));
          setIsSaved(Boolean(kbRes.is_saved));
        }
        setDocs(docs);
        setAuthors(authors);
        setSignals(signals);
        const isOwner = kbRes && user.user_id === kbRes.owner_id;
        const roleCanManage = user.role === "admin" || user.role === "author" || user.role === "expert";
        if (isOwner && roleCanManage) {
          knowledgebaseService.getIngestionHistory(kb_id!).then(setEvents).catch(() => setEvents([]));
        } else {
          setEvents([]);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load desk details."))
      .finally(() => setLoading(false));
  }, [kb_id, user.user_id, user.role]);

  useEffect(() => {
    if (!kb_id || isManageRoute || !kb) return;
    if (viewRecordedRef.current) return;
    viewRecordedRef.current = true;
    const p = authService.isAuthenticated()
      ? knowledgebaseService.recordView(kb_id)
      : knowledgebaseService.recordPublicView(kb_id, getOrCreateViewerFingerprint());
    void p.catch(() => {});
  }, [kb_id, isManageRoute, kb]);

  useEffect(() => {
    if (!kb_id || !location.pathname.includes("/knowledgebases")) {
      setKbChats([]);
      return;
    }
    chatService.list(kb_id).then(setKbChats).catch(() => setKbChats([]));
  }, [kb_id]);

  useEffect(() => {
    const normalizedRole = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
    const canSubscribe = normalizedRole === "reader" || normalizedRole === "author" || normalizedRole === "admin";
    if (!canSubscribe || !kb || String(kb.owner_id ?? "") === String(user.user_id ?? "")) {
      setSubscribed(false);
      return;
    }
    subscriptionService
      .list()
      .then((rows) => setSubscribed(rows.some((row) => row.author_id === kb.owner_id)))
      .catch(() => setSubscribed(false));
  }, [kb, user.role]);

  const toggleLike = async () => {
    if (!kb_id || likeBusy) return;
    setLikeBusy(true);
    try {
      if (isLiked) {
        await likesService.unlike(kb_id);
        setIsLiked(false);
        setKb((prev) => (prev ? { ...prev, is_liked: false } : null));
      } else {
        await likesService.like(kb_id);
        setIsLiked(true);
        setKb((prev) => (prev ? { ...prev, is_liked: true } : null));
      }
    } catch {
      toast({ title: "Error", description: isLiked ? "Could not remove like." : "Could not like.", variant: "destructive" });
    } finally {
      setLikeBusy(false);
    }
  };

  const toggleSave = async () => {
    if (!kb_id || saveBusy) return;
    setSaveBusy(true);
    try {
      if (isSaved) {
        await savedService.unsave(kb_id);
        setIsSaved(false);
        setKb((prev) => (prev ? { ...prev, is_saved: false } : null));
      } else {
        await savedService.save(kb_id);
        setIsSaved(true);
        setKb((prev) => (prev ? { ...prev, is_saved: true } : null));
      }
    } catch {
      toast({ title: "Error", description: isSaved ? "Could not remove from saved." : "Could not save.", variant: "destructive" });
    } finally {
      setSaveBusy(false);
    }
  };

  const uploadDocumentFiles = async (files: File[]) => {
    if (!kb_id || files.length === 0) return;
    setUploading(true);
    setUploadQueueCount(files.length);
    const uploaded: KBDocument[] = [];
    const failures: string[] = [];
    try {
      for (const file of files) {
        try {
          const doc = await knowledgebaseService.uploadDocument(kb_id, file);
          uploaded.push(doc);
        } catch (err) {
          failures.push(err instanceof Error ? `${file.name}: ${err.message}` : `${file.name}: upload failed`);
        } finally {
          setUploadQueueCount((prev) => Math.max(0, prev - 1));
        }
      }
      if (uploaded.length > 0) {
        setDocs((prev) => [...uploaded, ...prev]);
      }
      const anyDeferred = uploaded.some((doc) => doc.extraction_deferred === true);
      if (anyDeferred) {
        toast({
          title: uploaded.length > 1 ? "Uploads received" : "Upload received",
          description:
            "Your files are saved on the server. Text extraction and indexing run in the background; this list updates automatically.",
        });
      } else if (uploaded.some((doc) => doc.status === "queued" || doc.ingestion_mode === "async")) {
        toast({
          title: uploaded.length > 1 ? "Uploads received" : "Upload received",
          description: "Queued for background indexing. Status updates automatically when the worker finishes.",
        });
      }
      if (uploaded.length === 1 && uploaded[0] && uploaded[0].status === "indexed") {
        toast({ title: "Upload complete", description: `${uploaded[0].title} is indexed and ready.` });
      }
      if (uploaded.length > 1 && failures.length === 0 && !anyDeferred) {
        toast({ title: "Batch upload complete", description: `${uploaded.length} documents uploaded successfully.` });
      }
      if (failures.length > 0) {
        toast({
          title: uploaded.length > 0 ? "Some files could not be uploaded" : "Upload failed",
          description: failures[0],
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload document.",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
      setUploadQueueCount(0);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    await uploadDocumentFiles(Array.from(e.dataTransfer.files || []));
  };

  const onDocFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    await uploadDocumentFiles(files);
  };

  const castVote = async (value: "up" | "down" | "neutral") => {
    if (!kb_id || voteBusy) return;
    setVoteBusy(true);
    try {
      const out = await knowledgebaseService.vote(kb_id, value);
      setKb((prev) =>
        prev
          ? {
              ...prev,
              user_vote: (out.your_vote as "up" | "down" | undefined) ?? null,
              upvote_count: out.upvote_count,
              downvote_count: out.downvote_count,
              trust_score: out.trust_score,
              trust_value: out.trust_value,
            }
          : null,
      );
    } catch (err) {
      toast({
        title: "Vote not recorded",
        description: err instanceof Error ? err.message : "Try again later.",
        variant: "destructive",
      });
    } finally {
      setVoteBusy(false);
    }
  };

  if (loading) return <div className="p-6"><SkeletonList count={4} /></div>;
  if (error) return <div className="p-6 text-confidence-low">{error}</div>;
  if (!kb) return <div className="p-6 text-muted-foreground">Desk not found.</div>;
  const normalizedRole = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
  const ownerId = String(kb.owner_id ?? "").trim();
  const userId = String(user.user_id ?? "").trim();
  const isOwner = ownerId !== "" && ownerId === userId;
  const canManage = normalizedRole === "admin" || (normalizedRole === "author" && isOwner);
  const canOpenDocumentPages = isOwner;
  const authorView = isManageRoute && canManage;
  const canUpload = authorView;
  if (isManageRoute && !canManage && kb_id) {
    navigate(`/knowledgebases/${kb_id}`, { replace: true });
    return null;
  }
  const toggleSubscription = async () => {
    const canSubscribe = normalizedRole === "reader" || normalizedRole === "author" || normalizedRole === "admin";
    if (!canSubscribe || subscriptionBusy || userId === ownerId) {
      return;
    }
    setSubscriptionBusy(true);
    try {
      if (subscribed) {
        await subscriptionService.unsubscribe(String(kb.owner_id));
        setSubscribed(false);
        toast({ title: "Subscription removed", description: "This publisher's published desks will appear less prominently in your feed." });
      } else {
        await subscriptionService.subscribe(String(kb.owner_id));
        setSubscribed(true);
        toast({ title: "Subscribed", description: "This publisher's published desks will now be boosted in your feed and dashboard." });
      }
    } catch (err) {
      toast({
        title: subscribed ? "Could not unsubscribe" : "Could not subscribe",
        description: err instanceof Error ? err.message : "Subscription update failed.",
        variant: "destructive",
      });
    } finally {
      setSubscriptionBusy(false);
    }
  };

  const onKbThumbnailSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !kb_id) return;
    setThumbBusy(true);
    try {
      const updated = await knowledgebaseService.uploadThumbnail(kb_id, file);
      setKb(updated);
      toast({ title: "Cover image updated", description: "Thumbnail is shown on lists and the landing page." });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload thumbnail.",
        variant: "destructive",
      });
    } finally {
      setThumbBusy(false);
    }
  };

  const confirmDeleteDocument = async () => {
    if (!kb_id || !docPendingDelete) return;
    setDeleteDocBusy(true);
    try {
      await knowledgebaseService.deleteDocument(kb_id, docPendingDelete.doc_id);
      setDocs((prev) => prev.filter((d) => d.doc_id !== docPendingDelete.doc_id));
      setKb((prev) =>
        prev ? { ...prev, doc_count: Math.max(0, (prev.doc_count ?? 0) - 1) } : null,
      );
      toast({
        title: "Document deleted",
        description: "The file and its index data were removed permanently.",
      });
      setDocPendingDelete(null);
    } catch (err) {
      toast({
        title: "Could not delete document",
        description: err instanceof Error ? err.message : "Try again later.",
        variant: "destructive",
      });
    } finally {
      setDeleteDocBusy(false);
    }
  };

  const clearKbThumbnail = async () => {
    if (!kb_id || thumbBusy) return;
    setThumbBusy(true);
    try {
      const updated = await knowledgebaseService.patch(kb_id, { thumbnail_url: "" });
      setKb(updated);
      toast({ title: "Cover removed", description: "The desk no longer uses a custom thumbnail." });
    } catch (err) {
      toast({
        title: "Could not update",
        description: err instanceof Error ? err.message : "Try again later.",
        variant: "destructive",
      });
    } finally {
      setThumbBusy(false);
    }
  };

  const createReaderChat = async () => {
    if (!kb_id || creatingChat) {
      return;
    }
    setCreatingChat(true);
    try {
      const chat = await chatService.create({ kb_id, title: `Chat for ${kb?.name ?? "desk"}` });
      navigate(`/chats/${chat.chat_id}`);
    } catch (err) {
      toast({
        title: "Could not create chat",
        description: err instanceof Error ? err.message : "Chat creation failed.",
        variant: "destructive",
      });
    } finally {
      setCreatingChat(false);
    }
  };

  const buildShareDeskPost = () => {
    const deskUrl = `${window.location.origin}/knowledgebases/${encodeURIComponent(kb.kb_id)}`;
    const ownerTrust = authors.find((a) => String(a.author_id).trim() === ownerId)?.trust_score;
    const reputation = typeof ownerTrust === "number" ? `${Math.round(ownerTrust)}/100` : "building";
    const tags = (kb.tags ?? []).slice(0, 4).map((t) => `#${String(t).replace(/\s+/g, "")}`).join(" ");
    const trust = Number.isFinite(kb.trust_score) ? `${Math.round(kb.trust_score)}/100` : "growing";
    const description = (kb.description ?? "").trim() || "A grounded knowledge desk on Aierex.";
    return [
      `Discover "${kb.name}" on Aierex`,
      "",
      description,
      "",
      `Trust signal: ${trust} · Publisher reputation: ${reputation}`,
      // Queries count intentionally omitted from the shareable post — it can fluctuate
      // post-share and tends to read as a vanity stat in social copy. We keep
      // domain + doc count which describe the desk's scope without dating quickly.
      `Domain: ${kb.domain || "General"} · Docs: ${kb.doc_count}`,
      tags ? `Tags: ${tags}` : "",
      "",
      "Explore the desk here:",
      deskUrl,
      "",
      "#Aierex #KnowledgeDesk",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const shareDesk = async () => {
    const post = buildShareDeskPost();
    try {
      await navigator.clipboard.writeText(post);
      toast({
        title: "Desk post copied",
        description: "Copied to clipboard. You can now paste and share it on any social platform.",
      });
    } catch (err) {
      toast({
        title: "Could not copy",
        description: err instanceof Error ? err.message : "Clipboard copy failed. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <button onClick={() => navigate(authorView ? "/knowledgebases" : "/home")} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
          <ArrowLeft className="h-4 w-4" />
          {authorView ? "Back to Desks" : "Back to Home"}
        </button>
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="flex flex-col items-center gap-2 shrink-0">
              <div className="h-16 w-16 rounded-lg border border-border bg-muted/30 overflow-hidden shadow-inner flex items-center justify-center text-muted-foreground/40">
                {resolveMediaUrl(kb.thumbnail_url) ? (
                  <img src={resolveMediaUrl(kb.thumbnail_url)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <FileText className="h-7 w-7" aria-hidden />
                )}
              </div>
              {authorView && (
                <input
                  ref={thumbFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={onKbThumbnailSelected}
                />
              )}
              {authorView && (
                <div className="flex flex-col gap-1 w-full min-w-[7.5rem]">
                  <Button type="button" size="sm" variant="secondary" className="h-8 text-xs" disabled={thumbBusy} onClick={() => thumbFileRef.current?.click()}>
                    {thumbBusy ? "…" : "Cover image"}
                  </Button>
                  {(kb.thumbnail_url ?? "").trim() !== "" && (
                    <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" disabled={thumbBusy} onClick={() => void clearKbThumbnail()}>
                      Remove
                    </Button>
                  )}
                </div>
              )}
            </div>
            <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-medium text-foreground">{kb.name}</h1>
              <TrustBadge tier={kb.trust_tier} />
            </div>
            <p className="text-sm text-muted-foreground mt-1">{kb.description}</p>
            <div className="flex gap-2 flex-wrap mt-2">
              {kb.tags.map((tag) => (
                <span key={tag} className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{tag}</span>
              ))}
            </div>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            {(normalizedRole === "reader" || normalizedRole === "author" || normalizedRole === "admin") && userId !== ownerId && (
              <Button variant={subscribed ? "outline" : "secondary"} onClick={toggleSubscription} disabled={subscriptionBusy}>
                {subscribed ? "Subscribed" : "Subscribe"}
              </Button>
            )}
            {!authorView && userId !== ownerId && (
              <div className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5 gap-0.5">
                <Button
                  type="button"
                  variant={kb.user_vote === "up" ? "secondary" : "ghost"}
                  size="icon"
                  className="h-9 w-9"
                  disabled={voteBusy}
                  title={kb.user_vote === "up" ? "Remove upvote" : "Upvote"}
                  onClick={() => castVote(kb.user_vote === "up" ? "neutral" : "up")}
                >
                  <ThumbsUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant={kb.user_vote === "down" ? "secondary" : "ghost"}
                  size="icon"
                  className="h-9 w-9"
                  disabled={voteBusy}
                  title={kb.user_vote === "down" ? "Remove downvote" : "Downvote"}
                  onClick={() => castVote(kb.user_vote === "down" ? "neutral" : "down")}
                >
                  <ThumbsDown className="h-4 w-4" />
                </Button>
              </div>
            )}
            {!authorView && (
              <Button variant={isLiked ? "outline" : "secondary"} size="icon" onClick={toggleLike} disabled={likeBusy} title={isLiked ? "Unlike" : "Like"}>
                <Heart className={cn("h-4 w-4", isLiked && "fill-destructive text-destructive")} />
              </Button>
            )}
            {!authorView && (
              <Button variant={isSaved ? "outline" : "secondary"} size="icon" onClick={toggleSave} disabled={saveBusy} title={isSaved ? "Remove from saved" : "Save"}>
                <Bookmark className={cn("h-4 w-4", isSaved && "fill-primary text-primary")} />
              </Button>
            )}
            {/*
              Reader entry-points (Start New Chat / Query this desk) used to live up
              here as well as inside the "Query this desk" overview card below. The
              upper duplicates were removed to declutter the action bar — the lower
              card is the single source of truth for both flows now (it still hosts
              "New Chat" + "Quick Query" buttons and the chat list for this desk).
            */}
            {isOwner && (
              <div className="flex items-center gap-2">
                <Button variant="outline" className="gap-2" onClick={() => void shareDesk()}>
                  Share this desk
                </Button>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Share guidance">
                      <Info className="h-4 w-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-80">
                    <p className="text-sm font-medium text-foreground">How sharing helps</p>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      This copies a ready-to-post desk message with your desk link. Share it on social platforms to drive faster qualified reach and improve discovery and monetization potential.
                    </p>
                  </PopoverContent>
                </Popover>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stats row */}
      <div
        className={cn(
          "grid gap-4",
          !authorView ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" : "grid-cols-2 md:grid-cols-4",
        )}
      >
        {(authorView
          ? [
              { label: "Documents", value: String(kb.doc_count) },
              { label: "Total Queries", value: kb.query_count.toLocaleString() },
              { label: "Trust level", kind: "trust" as const },
              { label: "Domain", value: kb.domain },
            ]
          : [
              { label: "Documents", value: String(kb.doc_count) },
              { label: "Queries", value: kb.query_count.toLocaleString() },
              { label: "Trust level", kind: "trust" as const },
              { label: "Unique views", value: kb.unique_view_count ?? "—" },
              { label: "Votes ↑ / ↓", value: `${kb.upvote_count ?? 0} / ${kb.downvote_count ?? 0}` },
              { label: "Likes (excl. publisher)", value: kb.like_count ?? "—" },
            ]
        ).map((s) => (
          <div key={s.label} className="rounded-lg border border-border bg-card p-4 shadow-sm">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            {"kind" in s && s.kind === "trust" ? (
              <div className="mt-1">
                <TrustBadge tier={kb.trust_tier} size="sm" />
              </div>
            ) : (
              <p className="text-lg font-medium mt-1 text-foreground tabular-nums">{"value" in s ? s.value : ""}</p>
            )}
          </div>
        ))}
      </div>

      {authorManageView ? (
        <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-3">
            <Switch
              id="desk-platform-unlisted"
              checked={Boolean(kb.platform_unlisted)}
              disabled={unlistBusy}
              onCheckedChange={async (checked) => {
                if (!kb_id) return;
                setUnlistBusy(true);
                try {
                  const updated = await knowledgebaseService.patch(kb_id, { platform_unlisted: checked });
                  setKb(updated);
                  toast({
                    title: checked ? "Desk unlisted" : "Desk listed again",
                    description: checked
                      ? "This desk is hidden from feeds and public discovery. It appears under Unlisted on your Desks page."
                      : "Readers can discover this desk again on public surfaces (subject to your other visibility settings).",
                  });
                } catch (err) {
                  toast({
                    title: "Could not update visibility",
                    description: err instanceof Error ? err.message : "Try again later.",
                    variant: "destructive",
                  });
                } finally {
                  setUnlistBusy(false);
                }
              }}
            />
            <Label htmlFor="desk-platform-unlisted" className="text-sm font-medium cursor-pointer leading-snug">
              Unlisted from platform
            </Label>
          </div>
          <p className="text-sm text-muted-foreground sm:flex-1 sm:min-w-0">
            Unlisted desks stay fully editable for you but are not shown to other readers platform-wide. Desk deletion is not
            available yet.
          </p>
        </div>
      ) : null}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="documents">Documents ({docs.length})</TabsTrigger>
          {authorView && <TabsTrigger value="ingestion">Ingestion Log</TabsTrigger>}
          <TabsTrigger value="authors">Publishers ({authors.length})</TabsTrigger>
          <TabsTrigger value="trust">Trust Signals</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4 mt-4">
          {!authorView && (
            <div className="rounded-xl border bg-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="font-medium">Query this desk</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    This desk page is your reader hub. Start a persistent desk chat, run a quick one-off query, or reopen an
                    existing chat scoped to this desk.
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Button variant="outline" onClick={createReaderChat} disabled={creatingChat} className="gap-2">
                    <Plus className="h-4 w-4" />
                    New Chat
                  </Button>
                  <Button onClick={() => navigate(`/chats/studio?kb=${kb_id}`)}>Quick Query</Button>
                </div>
              </div>
              <div className="space-y-2">
                {kbChats.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No chats yet for this desk. Start one and the history will stay attached to this desk.</p>
                ) : (
                  kbChats.slice(0, 6).map((chat) => (
                    <button
                      key={chat.chat_id}
                      onClick={() => navigate(`/chats/${chat.chat_id}`)}
                      className="w-full rounded-lg border bg-background px-4 py-3 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
                    >
                      <p className="font-medium">{chat.title}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {chat.message_count} messages · {new Date(chat.updated_at).toLocaleString()}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
          <div className="rounded-xl border bg-card p-5">
            <h3 className="font-medium mb-1">Trust signal</h3>
            <p className="text-xs text-muted-foreground mb-3">
              This meter reflects how readers and activity patterns influence this desk&apos;s standing—not a formula you need to manage by hand.
            </p>
            <ConfidenceMeter confidence={kb.trust_score / 100} size="lg" />
          </div>
          <div className="rounded-xl border bg-card p-5">
            <h3 className="font-medium mb-1">About</h3>
            <p className="text-sm text-muted-foreground">{kb.description}</p>
            <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div><span className="text-muted-foreground">Publisher:</span> <span className="font-medium">{kb.owner_name}</span></div>
              <div><span className="text-muted-foreground">Domain:</span> <span className="font-medium">{kb.domain}</span></div>
              <div><span className="text-muted-foreground">Created:</span> <span className="font-medium">{new Date(kb.created_at).toLocaleDateString()}</span></div>
              <div><span className="text-muted-foreground">Updated:</span> <span className="font-medium">{new Date(kb.updated_at).toLocaleDateString()}</span></div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="documents" className="mt-4 space-y-4">
          {canUpload ? (
            <div
              onDrop={handleDrop}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onClick={() => !uploading && docFileRef.current?.click()}
              className={cn(
                "border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer",
                dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
              )}
            >
              <input
                ref={docFileRef}
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.txt,.csv,.md"
                className="hidden"
                onChange={onDocFilesSelected}
              />
              {uploading ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 text-primary animate-spin" />
                  <p className="text-sm font-medium">Uploading…</p>
                  <p className="text-xs text-muted-foreground">
                    {uploadQueueCount > 0 ? `${uploadQueueCount} file(s) remaining in queue.` : "Sending the current file…"}
                  </p>
                  <p className="text-xs text-muted-foreground/90 max-w-md leading-relaxed">
                    Extraction and indexing run in the background after upload; you can leave this page.
                  </p>
                  {uploadSlowHint ? (
                    <p className="text-xs text-muted-foreground max-w-md leading-relaxed mt-1">
                      Still uploading — large files or a slow connection can take a while before the server responds.
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-medium">Drag & drop files here or click to pick from device</p>
                  <p className="text-xs text-muted-foreground">Supports multiple files (PDF, DOCX, TXT, CSV, MD). Uploaded sequentially.</p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground">
              This is a published knowledge desk. Readers can inspect its indexed documents and run queries, while document
              management stays private to the publisher.
            </div>
          )}

          <div className="space-y-2">
            {docs.map((doc) => {
              const st = docStatusAppearance(doc.status);
              const StatusIcon = st.icon;
              const spin =
                doc.status === "indexing" ||
                doc.status === "queued" ||
                doc.status === "processing";
              const tags = Array.isArray(doc.tags) ? doc.tags : [];
              const ft = (doc.file_type ?? "file").toUpperCase();
              const sizeKb = typeof doc.file_size_kb === "number" && doc.file_size_kb > 0 ? doc.file_size_kb : 1;
              const snippet = documentListSnippet(doc);
              return (
                <div
                  key={doc.doc_id}
                  className="flex items-stretch gap-1 rounded-lg border bg-card transition-colors hover:border-primary/40 hover:bg-primary/[0.03]"
                >
                  {canOpenDocumentPages ? (
                    <Link
                      to={`/knowledgebases/${kb_id}/documents/${encodeURIComponent(doc.doc_id)}`}
                      className="flex flex-1 items-start gap-4 p-4 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                    >
                      <FileText className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" aria-hidden />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground">{doc.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {ft} · {sizeKb}KB{doc.page_count ? ` · ${doc.page_count} pages` : ""}
                        </p>
                        {snippet ? (
                          <p className="text-xs text-muted-foreground mt-2 line-clamp-3 leading-relaxed">{snippet}</p>
                        ) : null}
                      </div>
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="hidden sm:flex flex-wrap justify-end gap-1 max-w-[10rem]">
                          {tags.map((t) => (
                            <span key={t} className="text-[10px] bg-muted px-2 py-0.5 rounded-full text-muted-foreground">
                              {t}
                            </span>
                          ))}
                        </div>
                        <div className={cn("flex items-center gap-1.5 text-xs font-medium", st.color)}>
                          <StatusIcon className={cn("h-4 w-4", spin && "animate-spin")} />
                          {st.label}
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground hidden sm:block" aria-hidden />
                      </div>
                    </Link>
                  ) : (
                    <div className="flex flex-1 items-start gap-4 p-4 text-left min-w-0">
                      <FileText className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" aria-hidden />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground">{doc.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {ft} · {sizeKb}KB{doc.page_count ? ` · ${doc.page_count} pages` : ""}
                        </p>
                        {snippet ? (
                          <p className="text-xs text-muted-foreground mt-2 line-clamp-3 leading-relaxed">{snippet}</p>
                        ) : null}
                        <p className="text-[11px] text-muted-foreground mt-2">
                          Document page is visible only to this desk&apos;s publisher.
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="hidden sm:flex flex-wrap justify-end gap-1 max-w-[10rem]">
                          {tags.map((t) => (
                            <span key={t} className="text-[10px] bg-muted px-2 py-0.5 rounded-full text-muted-foreground">
                              {t}
                            </span>
                          ))}
                        </div>
                        <div className={cn("flex items-center gap-1.5 text-xs font-medium", st.color)}>
                          <StatusIcon className={cn("h-4 w-4", spin && "animate-spin")} />
                          {st.label}
                        </div>
                      </div>
                    </div>
                  )}
                  {authorManageView ? (
                    <div className="flex items-center pr-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        title="Delete document"
                        onClick={() => setDocPendingDelete(doc)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </TabsContent>

        {authorView && (
          <TabsContent value="ingestion" className="mt-4">
            <div className="rounded-xl border bg-card divide-y divide-border">
              {events.map((ev) => (
                <div key={ev.event_id} className="flex items-start gap-3 p-4">
                    <div className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0", {
                    "bg-confidence-high": ev.event_type === "completed",
                    "bg-confidence-med": ev.event_type === "indexing",
                    "bg-confidence-low": ev.event_type === "failed",
                    "bg-primary": ev.event_type === "upload" || ev.event_type === "queued",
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
        )}

        <TabsContent value="authors" className="mt-4">
          <div className="space-y-2">
            {authors.map((author) => (
              <div key={author.author_id} className="flex items-center gap-3 rounded-lg border bg-card p-4">
                <button
                  type="button"
                  onClick={() => navigate(`/public/authors/${author.author_id}`)}
                  className="flex min-w-0 flex-1 items-center gap-4 text-left"
                >
                  <div className="w-9 h-9 rounded-full bg-gradient-primary flex items-center justify-center shrink-0">
                    <span className="text-sm font-medium text-white">{author.name[0]}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{author.name}</p>
                    <AuthorReputationSubline score={author.trust_score} className="mt-1" />
                    <p className="text-xs text-muted-foreground mt-1">{author.domain} · {author.doc_count} docs</p>
                  </div>
                </button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 gap-1.5 border-blue-400/45 bg-blue-500/10 text-blue-700 hover:bg-blue-500/15 hover:text-blue-800 dark:border-emerald-400/45 dark:bg-emerald-500/12 dark:text-emerald-300 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-200"
                  onClick={openConsultPrompt}
                >
                  <MessageCircleMore className="h-4 w-4" />
                  Consult
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="trust" className="mt-4">
          <div className="space-y-2">
            {signals.map((sig) => (
              <div key={sig.signal_id} className="flex items-start gap-4 rounded-lg border bg-card p-4">
                <div className={cn("w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-medium", sig.impact > 0 ? "bg-confidence-high-bg text-confidence-high" : "bg-confidence-low-bg text-confidence-low")}>
                  {sig.impact > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium">{sig.description}</p>
                  <p className="text-xs text-muted-foreground">{sig.actor_name} · {new Date(sig.created_at).toLocaleDateString()}</p>
                </div>
                <span className={cn("text-sm font-medium shrink-0", sig.impact > 0 ? "text-confidence-high" : "text-confidence-low")}>
                  {sig.impact > 0 ? "Helps trust" : "Hurts trust"}
                </span>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <AlertDialog open={docPendingDelete !== null} onOpenChange={(open) => !open && !deleteDocBusy && setDocPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this document permanently?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  This removes <span className="font-medium text-foreground">{docPendingDelete?.title ?? "this file"}</span>{" "}
                  from your desk, the database, and the search index. Readers will no longer see it or get answers from it.
                </p>
                <p className="text-destructive/90">This action cannot be undone.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteDocBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteDocBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive"
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteDocument();
              }}
            >
              {deleteDocBusy ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
