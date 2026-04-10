import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { RightSidebar } from "./RightSidebar";
import { AuthenticatedFooter } from "./AuthenticatedFooter";
import { AuthenticatedSpaceBackdrop } from "./AuthenticatedSpaceBackdrop";
import { ChatHistoryRail } from "./ChatHistoryRail";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ChatRailLayoutContext } from "@/contexts/ChatRailLayoutContext";
import { isChatShellPath } from "@/lib/chatShellPaths";
import { useScrollbarReveal } from "@/hooks/useScrollbarReveal";
import { cn } from "@/lib/utils";

export function AppShell() {
  const location = useLocation();
  const sort = new URLSearchParams(location.search).get("sort");
  const showRightSidebar = location.pathname === "/home" && sort !== "history";
  const isChatLayout = isChatShellPath(location.pathname);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const mainScrollRef = useScrollbarReveal<HTMLDivElement>();

  useEffect(() => {
    if (!isChatLayout) setMobileChatOpen(false);
  }, [isChatLayout]);

  const chatRailValue = isChatLayout
    ? { mobileOpen: mobileChatOpen, setMobileOpen: setMobileChatOpen }
    : { mobileOpen: false, setMobileOpen: () => {} };

  return (
    <ChatRailLayoutContext.Provider value={chatRailValue}>
      <div className="authenticated-app-root relative min-h-svh w-full">
        <AuthenticatedSpaceBackdrop />
        <SidebarProvider className="relative z-10 flex min-h-svh w-full min-w-0 bg-transparent">
          <div className="flex flex-1 min-h-0 min-w-0 w-full">
            {!isChatLayout ? <Sidebar /> : null}
            {isChatLayout ? <ChatHistoryRail /> : null}
            <SidebarInset
              className={cn(
                "min-w-0 flex flex-col flex-1 text-foreground",
                "bg-background/52 backdrop-blur-xl dark:bg-background/46 supports-[backdrop-filter]:bg-background/48 supports-[backdrop-filter]:dark:bg-background/42",
              )}
            >
              <TopBar />
              <div className="flex flex-1 min-h-0">
                <div className="flex-1 min-w-0 min-h-0 flex flex-col" id="main-content" aria-label="Main content">
                  <div
                    ref={mainScrollRef}
                    className={cn("flex-1 min-h-0 overflow-auto scrollbar-reveal", isChatLayout && "flex flex-col")}
                  >
                    <Outlet />
                  </div>
                </div>
                {showRightSidebar ? (
                  <RightSidebar />
                ) : (
                  <div className="hidden lg:block w-72 shrink-0" aria-hidden />
                )}
              </div>
              <AuthenticatedFooter />
            </SidebarInset>
          </div>
        </SidebarProvider>
      </div>
    </ChatRailLayoutContext.Provider>
  );
}
