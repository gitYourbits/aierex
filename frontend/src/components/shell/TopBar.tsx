import { useState } from "react";
import { Search, ChevronDown, Sun, Moon, Menu } from "lucide-react";
import { authService } from "@/services/authService";
import { apiClient } from "@/services/apiClient";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

interface TopBarProps {
  onMobileMenuToggle?: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
}

export function TopBar({ onMobileMenuToggle, darkMode, onToggleDark }: TopBarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTenantId, setActiveTenantId] = useState(authService.getCurrentTenant().tenant_id);
  const user = authService.getCurrentUser();
  const normalizedRole = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
  const prefix = normalizedRole === "author" ? "/author" : "/reader";
  const tenants = authService.getTenants();
  const currentTenant = tenants.find((t) => t.tenant_id === activeTenantId) ?? authService.getCurrentTenant();
  const navigate = useNavigate();
  const searchPlaceholder =
    normalizedRole === "author"
      ? "Search your KBs and related threads, or ask your assistant..."
      : "Search knowledge, ask a question...";

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = searchQuery.trim();
    if (!text) {
      return;
    }
    try {
      const routed = await apiClient.post<{ intent: "search" | "question"; confidence: number; reason: string }>(
        "/router/intent",
        { text },
      );
      if (routed.intent === "search") {
        navigate(`${normalizedRole === "reader" ? "/reader/feed" : `${prefix}/knowledgebases`}?q=${encodeURIComponent(text)}`);
      } else {
        navigate(
          normalizedRole === "reader"
            ? `/reader/assistant?q=${encodeURIComponent(text)}`
            : `/author/assistant?q=${encodeURIComponent(text)}`,
        );
      }
    } catch {
      navigate(
        normalizedRole === "reader"
          ? `/reader/assistant?q=${encodeURIComponent(text)}`
          : `/author/assistant?q=${encodeURIComponent(text)}`,
      );
    }
  };

  const handleLogout = async () => {
    await authService.logout();
    navigate("/login");
  };

  return (
    <header className="h-16 border-b subtle-divider surface-panel sticky top-0 z-30 flex items-center px-4 md:px-5 gap-4">
      {/* Mobile menu */}
      <Button variant="ghost" size="icon" className="md:hidden" onClick={onMobileMenuToggle}>
        <Menu className="h-4 w-4" />
      </Button>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex-1 max-w-2xl">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 h-10 rounded-xl bg-background/70 border border-border/70 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/70 focus:border-primary/30 transition-all"
            aria-label="Global search"
          />
          <kbd className="absolute right-3 top-1/2 -translate-y-1/2 hidden sm:inline-flex h-5 items-center rounded border border-border px-1.5 font-mono text-[10px] text-muted-foreground">
            ⌘K
          </kbd>
        </div>
      </form>

      <div className="flex items-center gap-2 ml-auto">
        {/* Tenant switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-9 gap-1.5 hidden sm:flex text-xs rounded-xl border-border/70 bg-background/70">
              <span className="max-w-[100px] truncate">{currentTenant.name}</span>
              <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Switch Tenant</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {tenants.map((t) => (
              <DropdownMenuItem
                key={t.tenant_id}
                onClick={async () => {
                  await authService.switchTenant(t.tenant_id);
                  setActiveTenantId(t.tenant_id);
                }}
                className={cn("text-sm", t.tenant_id === currentTenant.tenant_id && "font-medium text-primary")}
              >
                {t.name}
                <span className="ml-auto text-xs text-muted-foreground">{t.plan}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Dark mode toggle */}
        <Button variant="ghost" size="icon" onClick={onToggleDark} className="h-9 w-9 rounded-xl border border-transparent hover:border-border/70">
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-muted/70 transition-colors border border-transparent hover:border-border/70">
              <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center ring-2 ring-primary/15">
                <span className="text-xs font-bold text-white">{user.name[0]}</span>
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-medium leading-none">{user.name.split(" ")[0]}</p>
                <p className="text-[10px] text-muted-foreground">{user.role}</p>
              </div>
              <ChevronDown className="h-3 w-3 text-muted-foreground hidden sm:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <p className="font-medium">{user.name}</p>
              <p className="text-xs text-muted-foreground font-normal">{user.email}</p>
              <div className="mt-1.5">
                <TrustBadge tier={user.trust_tier} score={user.reputation_score} size="sm" showScore />
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate(`${prefix}/settings`)} className="text-sm">Settings</DropdownMenuItem>
            <DropdownMenuItem onClick={handleLogout} className="text-sm text-red-500">Logout</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
