import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { chatService } from "@/services/chatService";
import { useChatsListQuery, useInvalidateChatsList } from "@/hooks/queries/chats";
import type { ChatRoom } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Home, MessageSquare, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { useChatRailLayout } from "@/contexts/ChatRailLayoutContext";
import { useScrollbarReveal } from "@/hooks/useScrollbarReveal";

function formatDateShort(s: string) {
  const d = new Date(s);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

function ChatListPanel({
  chats,
  loading,
  activeId,
  onDelete,
  onOpenRename,
  closeMobile,
}: {
  chats: ChatRoom[];
  loading: boolean;
  activeId: string | null;
  onDelete: (id: string) => void;
  onOpenRename: (chat: ChatRoom) => void;
  closeMobile: () => void;
}) {
  const scrollRef = useScrollbarReveal<HTMLDivElement>();

  if (loading) {
    return (
      <div className="flex-1 p-3 text-xs text-muted-foreground" aria-busy>
        Loading chats…
      </div>
    );
  }

  if (chats.length === 0) {
    return (
      <div className="flex-1 p-3 text-xs text-muted-foreground">
        No chats yet. Use <span className="text-foreground font-medium">New chat</span> in the main panel.
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto scrollbar-reveal p-2 space-y-1">
      {chats.map((chat) => {
        const isActive = activeId === chat.chat_id;
        return (
          <div
            key={chat.chat_id}
            className={cn(
              "rounded-lg border border-transparent transition-colors",
              isActive && "bg-sidebar-accent/70 border-sidebar-border text-sidebar-foreground",
            )}
          >
            <div className="flex items-center gap-0.5 pr-1">
              <Link
                to={`/chats/${chat.chat_id}`}
                onClick={closeMobile}
                className="min-w-0 flex-1 px-2 py-2 text-left rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
              >
                <p className="text-sm font-medium truncate">{chat.title || "Untitled chat"}</p>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {chat.kb_name ?? chat.kb_id ?? "KB"} · {formatDateShort(chat.updated_at)}
                </p>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-muted-foreground"
                    aria-label="Rename chat"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem
                    onClick={() => {
                      onOpenRename(chat);
                      closeMobile();
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5 mr-2" />
                    Rename
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                title="Delete chat"
                aria-label="Delete chat"
                onClick={() => onDelete(chat.chat_id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ChatHistoryRail() {
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const railCtx = useChatRailLayout();
  const { data, isPending, isError } = useChatsListQuery();
  const invalidateChatsList = useInvalidateChatsList();
  const chats = isError ? [] : (data ?? []);
  const loading = isPending;
  const [renameChat, setRenameChat] = useState<ChatRoom | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const activeMatch = location.pathname.match(/^\/chats\/([^/]+)$/);
  const activeId =
    activeMatch && activeMatch[1] !== "studio" ? activeMatch[1] : null;

  const closeMobile = () => railCtx?.setMobileOpen(false);

  const onDelete = async (chatId: string) => {
    try {
      await chatService.remove(chatId);
      if (activeId === chatId) navigate("/chats");
      invalidateChatsList();
      closeMobile();
    } catch {
      /* toast optional */
    }
  };

  const onOpenRename = (chat: ChatRoom) => {
    setRenameChat(chat);
    setRenameDraft(chat.title || "");
  };

  const saveRename = async () => {
    if (!renameChat || !renameDraft.trim()) return;
    try {
      await chatService.updateTitle(renameChat.chat_id, renameDraft.trim());
      setRenameChat(null);
      invalidateChatsList();
    } catch {
      /* ignore */
    }
  };

  const header = (
    <div className="shrink-0 p-3 border-b border-sidebar-border space-y-2">
      <div className="flex items-center gap-2 text-sidebar-foreground">
        <MessageSquare className="h-4 w-4 shrink-0 text-primary" />
        <span className="text-sm font-medium">Chats</span>
      </div>
      <Link
        to="/home"
        onClick={closeMobile}
        className="flex items-center gap-2 text-xs rounded-md px-2 py-1.5 text-muted-foreground hover:bg-sidebar-accent/40 hover:text-sidebar-foreground transition-colors"
      >
        <Home className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
        Home
      </Link>
      <Link
        to="/chats"
        onClick={closeMobile}
        className={cn(
          "block text-xs rounded-md px-2 py-1.5 transition-colors",
          location.pathname === "/chats" && !activeId
            ? "bg-sidebar-accent/80 text-sidebar-foreground font-medium"
            : "text-muted-foreground hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
        )}
      >
        New chat &amp; setup
      </Link>
    </div>
  );

  const list = (
    <ChatListPanel
      chats={chats}
      loading={loading}
      activeId={activeId}
      onDelete={onDelete}
      onOpenRename={onOpenRename}
      closeMobile={closeMobile}
    />
  );

  return (
    <>
      <aside className="hidden md:flex h-full max-h-full w-64 shrink-0 border-r border-sidebar-border bg-sidebar/92 backdrop-blur-md flex-col min-h-0 overflow-hidden z-[1] text-sidebar-foreground">
        {header}
        {list}
      </aside>

      <Sheet open={Boolean(isMobile && railCtx?.mobileOpen)} onOpenChange={(o) => railCtx?.setMobileOpen(o)}>
        <SheetContent side="left" className="w-[min(100vw,18rem)] p-0 flex flex-col md:hidden bg-sidebar text-sidebar-foreground">
          {header}
          {list}
        </SheetContent>
      </Sheet>

      <Dialog open={Boolean(renameChat)} onOpenChange={(o) => !o && setRenameChat(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename chat</DialogTitle>
          </DialogHeader>
          <Input
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && saveRename()}
            placeholder="Chat title"
            autoFocus
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setRenameChat(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={saveRename} disabled={!renameDraft.trim()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
