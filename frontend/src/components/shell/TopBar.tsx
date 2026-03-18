import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  Sun,
  Moon,
  LogOut,
  Settings,
  User,
  ChevronDown,
  Bell,
  MessageCircle,
  Building2,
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
import { apiClient } from "@/services/apiClient";

const NOTIFICATION_COUNT = 0; // TBS: backend notification count

export function TopBar() {
  const [searchQuery, setSearchQuery] = useState("");
  const { user, tenant, tenants } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const searchPlaceholder = "Search experiences, communities, people...";

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = searchQuery.trim();
    if (!text) return;
    try {
      const routed = await apiClient.post<{ intent: "search" | "question"; confidence: number; reason: string }>(
        "/router/intent",
        { text },
      );
      if (routed.intent === "search") {
        navigate(`/home?q=${encodeURIComponent(text)}`);
      } else {
        navigate(`/assistant?q=${encodeURIComponent(text)}`);
      }
    } catch {
      navigate(`/assistant?q=${encodeURIComponent(text)}`);
    }
    setSearchQuery("");
  };

  const handleLogout = async () => {
    await authService.logout();
    navigate("/login");
  };

  const handleSwitchTenant = async (tenantId: string) => {
    await authService.switchTenant(tenantId);
    navigate("/home");
  };

  return (
    <header className="sticky top-0 z-50 h-14 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-full items-center gap-4 px-4">
        <form onSubmit={handleSearch} className="flex-1 min-w-0 max-w-2xl">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="pl-9 h-9 bg-secondary/50 border-0 focus-visible:ring-1 w-full"
              aria-label="Global search"
            />
          </div>
        </form>

        <div className="flex items-center gap-0.5 shrink-0 ml-auto">
          {tenants.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5 h-9 px-2.5">
                  <Building2 className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline text-xs truncate max-w-[100px]">{tenant?.name || "Tenant"}</span>
                  <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {tenants.map((t) => (
                  <DropdownMenuItem
                    key={t.tenant_id}
                    onClick={() => handleSwitchTenant(t.tenant_id)}
                    className={t.tenant_id === tenant?.tenant_id ? "font-medium bg-accent" : ""}
                  >
                    {t.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <Button variant="ghost" size="icon" className="relative h-9 w-9 shrink-0" onClick={() => { /* TBS: notifications */ }}>
            <Bell className="h-4 w-4" />
            {NOTIFICATION_COUNT > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-medium text-destructive-foreground">
                {NOTIFICATION_COUNT}
              </span>
            )}
            <span className="sr-only">Notifications</span>
          </Button>
          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => navigate("/chats")}>
            <MessageCircle className="h-4 w-4" />
            <span className="sr-only">Chat</span>
          </Button>

          <div className="w-px h-6 bg-border mx-1 shrink-0" aria-hidden />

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
                <div className="h-6 w-6 rounded-full bg-foreground/10 flex items-center justify-center shrink-0">
                  <User className="h-3.5 w-3.5" />
                </div>
                <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <div className="px-2 py-1.5 text-sm font-medium">{user?.name || "User"}</div>
              <div className="px-2 pb-1.5 text-xs text-muted-foreground">{user?.email}</div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/settings")}>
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
