import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { trustService } from "@/services/trustService";
import { chatService } from "@/services/chatService";
import { subscriptionService } from "@/services/subscriptionService";
import type { ActivityItem, ChatRoom, Subscription } from "@/types";

export default function ReaderDashboardPage() {
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    trustService.getActivity().then((rows) => setActivity(rows.slice(0, 12))).catch(() => setActivity([]));
    chatService.list().then(setChats).catch(() => setChats([]));
    subscriptionService.list().then(setSubscriptions).catch(() => setSubscriptions([]));
  }, []);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Reader Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Your recent platform activity, KB-scoped chats, and subscriptions.</p>
      </div>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Subscriptions</h2>
        <div className="mt-3 space-y-2">
          {subscriptions.slice(0, 8).map((item) => (
            <button
              key={item.tenant_id}
              className="block text-left w-full rounded-lg border bg-background px-4 py-3 text-sm text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => navigate("/reader/feed")}
            >
              {item.name} {item.domain ? `· ${item.domain}` : ""} · subscribed {new Date(item.subscribed_at).toLocaleDateString()}
            </button>
          ))}
          {subscriptions.length === 0 && <p className="text-sm text-muted-foreground">No subscriptions yet. Subscribe to an author from any KB page.</p>}
        </div>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Recent Chat History</h2>
        <div className="mt-3 space-y-2">
          {chats.slice(0, 8).map((chat) => (
            <button
              key={chat.chat_id}
              onClick={() => navigate(`/reader/query/chats/${chat.chat_id}`)}
              className="block w-full rounded-lg border bg-background px-4 py-3 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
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
      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Recent Activity</h2>
        <div className="mt-3 space-y-2">
          {activity.map((item) => (
            <button
              key={item.activity_id}
              onClick={() => {
                const path = typeof item.metadata?.path === "string" ? item.metadata.path : "";
                if (path) {
                  navigate(path);
                }
              }}
              className="block w-full rounded-lg border bg-background px-4 py-3 text-left hover:border-primary/40 hover:bg-primary/5 transition-colors"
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
