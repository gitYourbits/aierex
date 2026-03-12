import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { trustService } from "@/services/trustService";
import { chatService } from "@/services/chatService";
import { subscriptionService } from "@/services/subscriptionService";
import type { ActivityItem, ChatRoom, Subscription } from "@/types";
import { SkeletonList } from "@/components/shared/StateComponents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Compass, MessageSquare, Rss } from "lucide-react";

export default function ReaderDashboardPage() {
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([
      trustService.getActivity().then((rows) => rows.slice(0, 12)).catch(() => []),
      chatService.list().catch(() => []),
      subscriptionService.list().catch(() => []),
    ]).then(([activityRows, chatRows, subscriptionRows]) => {
      setActivity(activityRows);
      setChats(chatRows);
      setSubscriptions(subscriptionRows);
    }).finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="max-w-5xl mx-auto px-4 py-6"><SkeletonList count={5} /></div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-8">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Your recent platform activity, KB-scoped chats, and subscribed author workspaces.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/reader/feed")}>
            <Rss className="h-4 w-4 mr-1.5" />
            Open Feed
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/reader/community")}>
            <MessageSquare className="h-4 w-4 mr-1.5" />
            Community
          </Button>
        </div>
      </div>

      <section className="rounded-2xl border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">Subscriptions</h2>
        </div>
        <div className="space-y-2">
          {subscriptions.slice(0, 8).map((item) => (
            <button
              key={item.tenant_id}
              className="block text-left w-full rounded-xl border bg-background px-4 py-3 text-sm text-muted-foreground hover:border-primary/30 hover:bg-primary/5 hover:text-foreground transition-colors"
              onClick={() => navigate("/reader/feed")}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-foreground">{item.name}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {item.domain ? `${item.domain} · ` : ""}subscribed {new Date(item.subscribed_at).toLocaleDateString()}
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px]">Subscribed</Badge>
              </div>
            </button>
          ))}
          {subscriptions.length === 0 && <p className="text-sm text-muted-foreground">No subscriptions yet. Subscribe to an author from any KB page.</p>}
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 space-y-4">
        <h2 className="font-semibold">Recent Chat History</h2>
        <div className="space-y-2">
          {chats.slice(0, 8).map((chat) => (
            <button
              key={chat.chat_id}
              onClick={() => navigate(`/reader/query/chats/${chat.chat_id}`)}
              className="block w-full rounded-xl border bg-background px-4 py-3 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
            >
              <p className="text-sm font-medium">{chat.title}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {chat.kb_name ?? chat.kb_id ?? "KB chat"} · {chat.message_count} messages · {new Date(chat.updated_at).toLocaleString()}
              </p>
            </button>
          ))}
          {chats.length === 0 && <p className="text-sm text-muted-foreground">No chats yet.</p>}
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 space-y-4">
        <h2 className="font-semibold">Recent Activity</h2>
        <div className="space-y-2">
          {activity.map((item) => (
            <button
              key={item.activity_id}
              onClick={() => {
                const path = typeof item.metadata?.path === "string" ? item.metadata.path : "";
                if (path) {
                  navigate(path);
                }
              }}
              className="block w-full rounded-xl border bg-background px-4 py-3 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
            >
              <p className="text-sm font-medium">{item.description}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {item.actor_name} · {new Date(item.created_at).toLocaleString()}
                {item.metadata?.label ? ` · ${item.metadata.label}` : ""}
              </p>
            </button>
          ))}
          {activity.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
        </div>
      </section>
    </div>
  );
}
