import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Search,
  Sun,
  Moon,
  LogOut,
  Settings,
  User,
  Bell,
  MessageCircle,
  ChevronDown,
  Home,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/lib/theme";
import { useAuth } from "@/hooks/useAuth";
import { authService } from "@/services/authService";
import { useNotificationUnread } from "@/hooks/useNotificationUnread";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { useChatRailLayout } from "@/contexts/ChatRailLayoutContext";
import { useShellChrome } from "@/contexts/ShellChromeContext";
import { isChatShellPath } from "@/lib/chatShellPaths";
import { resolveMediaUrl } from "@/utils/mediaUrl";

export function TopBar() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isMobile } = useSidebar();
  const chatRail = useChatRailLayout();
  const { homeRightSidebarOpen, toggleHomeRightSidebar, isHomeRightRailApplicable } = useShellChrome();
  const isChatLayout = isChatShellPath(location.pathname);
  const isHomePage = location.pathname === "/home";
  const showMainSidebarTrigger = !isChatLayout && (isMobile || isHomePage);
  const unreadNotifications = useNotificationUnread(40000);
  const avatarSrc = resolveMediaUrl(user?.avatar_url);
  const searchPlaceholder = "Search desks, discussions, or publishers…";
  const [searchQuery, setSearchQuery] = useState(() =>
    isHomePage ? searchParams.get("q") ?? "" : "",
  );

  // Keep the top-bar input in sync with the Home feed's `?q=` param so navigations
  // (back/forward, sidebar links that change the URL, etc.) reflect in the box too.
  useEffect(() => {
    if (isHomePage) {
      setSearchQuery(searchParams.get("q") ?? "");
    } else {
      setSearchQuery("");
    }
  }, [isHomePage, searchParams]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const text = searchQuery.trim();
    if (isHomePage) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (text) next.set("q", text);
          else next.delete("q");
          return next;
        },
        { replace: true },
      );
      return;
    }
    navigate(text ? `/home?q=${encodeURIComponent(text)}` : "/home");
  };

  const onSearchInputChange = (value: string) => {
    setSearchQuery(value);
    if (!isHomePage) return;
    // Live-sync to URL only on /home so the feed filters as the user types,
    // matching the previous in-page search behaviour without a second input.
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const trimmed = value.trim();
        if (trimmed) next.set("q", trimmed);
        else next.delete("q");
        return next;
      },
      { replace: true },
    );
  };

  const handleLogout = async () => {
    await authService.logout();
    navigate("/login");
  };

  return (
    <header className="sticky top-0 z-50 h-14 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-full items-center gap-2 sm:gap-3 px-3 sm:px-4">
        {isChatLayout ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 h-9 w-9"
            aria-label="Home"
            title="Home"
            onClick={() => navigate("/home")}
          >
            <Home className="h-4 w-4" />
          </Button>
        ) : null}
        {showMainSidebarTrigger ? (
          <SidebarTrigger className="shrink-0 h-9 w-9" aria-label="Toggle navigation sidebar" />
        ) : null}
        {isMobile && isChatLayout && chatRail ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 h-9 w-9"
            aria-label="Open chat list"
            onClick={() => chatRail.setMobileOpen(true)}
          >
            <MessageCircle className="h-4 w-4" />
          </Button>
        ) : null}
        <form onSubmit={handleSearch} className="flex-1 min-w-0 max-w-2xl">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="pl-9 h-9 bg-secondary/50 border-0 focus-visible:ring-1 w-full"
              aria-label="Search desks, discussions, or publishers"
            />
          </div>
        </form>

        <div className="flex items-center gap-0.5 shrink-0 ml-auto">
          <Button
            variant="ghost"
            size="icon"
            className="relative h-9 w-9 shrink-0"
            onClick={() => navigate("/notifications")}
          >
            <Bell className="h-4 w-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 px-0.5 items-center justify-center rounded-full bg-destructive text-[10px] font-medium text-destructive-foreground tabular-nums">
                {unreadNotifications > 9 ? "9+" : unreadNotifications}
              </span>
            )}
            <span className="sr-only">Notifications</span>
          </Button>
          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => navigate("/chats")}>
            <MessageCircle className="h-4 w-4" />
            <span className="sr-only">Chat</span>
          </Button>

          <div className="w-px h-6 bg-border mx-1 shrink-0" aria-hidden />

          {isHomeRightRailApplicable && !isChatLayout ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden lg:flex shrink-0 h-9 w-9"
              aria-label={homeRightSidebarOpen ? "Hide Home sidebar" : "Show Home sidebar"}
              aria-pressed={homeRightSidebarOpen}
              title={homeRightSidebarOpen ? "Hide right sidebar" : "Show right sidebar"}
              onClick={() => toggleHomeRightSidebar()}
            >
              {homeRightSidebarOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1.5 h-9 px-2 shrink-0">
                <div className="h-6 w-6 rounded-full bg-foreground/10 flex items-center justify-center shrink-0 overflow-hidden">
                  {avatarSrc ? (
                    <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <User className="h-3.5 w-3.5" />
                  )}
                </div>
                <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <div className="px-2 py-1.5 text-sm font-medium">{user?.name || "User"}</div>
              <div className="px-2 pb-1.5 text-xs text-muted-foreground">{user?.email}</div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/profile")}>
                <User className="mr-2 h-4 w-4" /> Profile
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/settings")}>
                <Settings className="mr-2 h-4 w-4" /> Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" /> Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
