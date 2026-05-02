import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { RightSidebar } from "./RightSidebar";
import { AuthenticatedFooter } from "./AuthenticatedFooter";
import { AuthenticatedSpaceBackdrop } from "./AuthenticatedSpaceBackdrop";
import { ChatHistoryRail } from "./ChatHistoryRail";
import { PlatformAssistantFab } from "./PlatformAssistantFab";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ChatRailLayoutContext } from "@/contexts/ChatRailLayoutContext";
import { useShellChrome } from "@/contexts/ShellChromeContext";
import { isChatShellPath, isChatRoomDetailPath } from "@/lib/chatShellPaths";
import { useScrollbarReveal } from "@/hooks/useScrollbarReveal";
import { cn } from "@/lib/utils";
import { BetaBanner } from "@/components/shared/BetaBanner";

export function AppShell() {
  const location = useLocation();
  const { homeRightSidebarOpen, isHomeRightRailApplicable } = useShellChrome();
  const showRightSidebar = isHomeRightRailApplicable && homeRightSidebarOpen;
  const isChatLayout = isChatShellPath(location.pathname);
  const isChatRoomDetail = isChatRoomDetailPath(location.pathname);
  /** Shell scrolls main column; chat room uses only the in-page message list + fixed composer. */
  const useShellMainScroll = !isChatRoomDetail;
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
      <div className="authenticated-app-root relative h-svh max-h-[100dvh] min-h-0 w-full overflow-hidden">
        <AuthenticatedSpaceBackdrop />
        <SidebarProvider className="relative z-10 flex h-full min-h-0 max-h-full w-full min-w-0 flex-col bg-transparent">
          <div className="flex h-full min-h-0 flex-1 min-w-0 w-full">
            {!isChatLayout ? <Sidebar /> : null}
            {isChatLayout ? <ChatHistoryRail /> : null}
            <SidebarInset
              className={cn(
                "min-w-0 min-h-0 flex flex-col flex-1 h-full max-h-full text-foreground",
                "bg-background/52 backdrop-blur-xl dark:bg-background/46 supports-[backdrop-filter]:bg-background/48 supports-[backdrop-filter]:dark:bg-background/42",
              )}
            >
              <TopBar />
              <div className="flex flex-1 min-h-0 min-w-0">
                <div
                  className="flex-1 min-w-0 min-h-0 flex flex-col"
                  id="main-content"
                  aria-label="Main content"
                >
                  {/* Beta notice only spans the main column — not the right sidebar rail */}
                  <div className="flex min-w-0 shrink-0 justify-center px-2 sm:px-4">
                    <div className="w-full min-w-0 max-w-3xl">
                      <BetaBanner />
                    </div>
                  </div>
                  <div
                    ref={useShellMainScroll ? mainScrollRef : undefined}
                    className={cn(
                      "flex-1 min-h-0 overflow-x-hidden scrollbar-reveal",
                      useShellMainScroll && "overflow-y-auto",
                      !useShellMainScroll && "flex flex-col overflow-hidden",
                      isChatLayout && useShellMainScroll && "flex flex-col",
                    )}
                  >
                    {isChatRoomDetail ? (
                      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        <Outlet />
                      </div>
                    ) : (
                      <div className="flex min-h-full flex-col">
                        {/*
                          Page content wrapper. ``flex-1 min-w-0`` keeps it
                          flowing in the column and lets the next sibling
                          (footer) sit below. We deliberately do NOT add
                          ``min-h-0`` here: that would let this wrapper
                          collapse below its natural content height on short
                          mobile viewports, causing tall page content to
                          overflow visibly under the footer's backdrop-blur
                          stacking context. Chat room detail (which needs an
                          internal flex column for its message scroller) is
                          handled in the branch above and never reaches here.
                        */}
                        <div className="flex-1 min-w-0">
                          <Outlet />
                        </div>
                        <AuthenticatedFooter />
                      </div>
                    )}
                  </div>
                </div>
                {showRightSidebar ? <RightSidebar /> : null}
              </div>
            </SidebarInset>
          </div>
        </SidebarProvider>
        <PlatformAssistantFab />
      </div>
    </ChatRailLayoutContext.Provider>
  );
}
