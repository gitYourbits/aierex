import { useEffect, useState } from "react";
import { trustService } from "@/services/trustService";
import { chatService } from "@/services/chatService";
import type { ActivityItem, ChatRoom } from "@/types";

export default function ReaderDashboardPage() {
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [chats, setChats] = useState<ChatRoom[]>([]);

  useEffect(() => {
    trustService.getActivity().then((rows) => setActivity(rows.slice(0, 12))).catch(() => setActivity([]));
    chatService.list().then(setChats).catch(() => setChats([]));
  }, []);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Reader Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Your recent activity, interests, and discussion history.</p>
      </div>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Recent Chats</h2>
        <div className="mt-3 space-y-2">
          {chats.slice(0, 8).map((chat) => (
            <div key={chat.chat_id} className="text-sm text-muted-foreground">
              {chat.title} · {new Date(chat.updated_at).toLocaleString()}
            </div>
          ))}
          {chats.length === 0 && <p className="text-sm text-muted-foreground">No chats yet.</p>}
        </div>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Recent Activity</h2>
        <div className="mt-3 space-y-2">
          {activity.map((item) => (
            <div key={item.activity_id} className="text-sm text-muted-foreground">
              {item.description}
            </div>
          ))}
          {activity.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
        </div>
      </section>
    </div>
  );
}
