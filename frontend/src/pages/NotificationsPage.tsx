import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { notificationService } from "@/services/notificationService";
import type { AppNotification } from "@/types";
import { Button } from "@/components/ui/button";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Bell, ChevronRight, MessageSquare, FileStack } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

function formatWhen(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

/** Heuristic icon from routing target (no explicit notification “types” in UI). */
function VisualForNotification(n: AppNotification) {
  const href = n.href || "";
  if (href.includes("/knowledgebases/") && href.includes("/manage")) {
    return FileStack;
  }
  return MessageSquare;
}

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    notificationService
      .list({ limit: 80 })
      .then(setItems)
      .catch((e) => {
        toast({
          title: "Could not load notifications",
          description: e instanceof Error ? e.message : "Try again.",
          variant: "destructive",
        });
      })
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openNotification = async (n: AppNotification) => {
    if (!n.href) return;
    try {
      if (!n.read) {
        await notificationService.markRead(n.notification_id);
        setItems((prev) =>
          prev.map((x) => (x.notification_id === n.notification_id ? { ...x, read: true } : x)),
        );
      }
    } catch {
      /* still navigate */
    }
    navigate(n.href);
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await notificationService.markAllRead();
      setItems((prev) => prev.map((x) => ({ ...x, read: true })));
      toast({ title: "All caught up" });
    } catch (e) {
      toast({
        title: "Could not update",
        description: e instanceof Error ? e.message : "",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const unread = items.filter((x) => !x.read).length;

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-foreground tracking-tight">Notifications</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-xl leading-relaxed">
            Updates on discussions you follow and on your knowledge base documents when indexing finishes. Open any card
            to go to the right place in the app.
          </p>
        </div>
        {unread > 0 ? (
          <Button variant="outline" size="sm" onClick={markAll} disabled={busy} className="shrink-0">
            Mark all read
          </Button>
        ) : null}
      </div>

      {loading ? (
        <SkeletonList count={5} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="You're all caught up"
          description="When someone replies in a discussion that involves you, or when a document you uploaded is indexed, it will show up here."
        />
      ) : (
        <ul className="space-y-3 list-none p-0 m-0">
          {items.map((n) => {
            const Icon = VisualForNotification(n);
            return (
              <li key={n.notification_id}>
                <button
                  type="button"
                  onClick={() => void openNotification(n)}
                  className={cn(
                    "w-full rounded-xl border border-border bg-card text-left shadow-sm transition-colors",
                    "hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    "flex gap-4 p-4 md:p-5",
                    !n.read && "border-primary/25 bg-primary/[0.03]",
                  )}
                >
                  <div
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg",
                      n.read ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary",
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-foreground leading-snug">{n.title}</p>
                      {!n.read ? (
                        <span className="shrink-0 h-2 w-2 rounded-full bg-primary mt-1.5" aria-label="Unread" />
                      ) : null}
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">{n.detail}</p>
                    {n.context?.thread_title ? (
                      <p className="text-xs text-muted-foreground">
                        Discussion: <span className="text-foreground/90">{n.context.thread_title}</span>
                      </p>
                    ) : null}
                    <p className="text-xs text-muted-foreground pt-1">{formatWhen(n.created_at)}</p>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground self-center" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
