import { useState } from "react";
import { Search, Bell, ChevronDown, Sun, Moon, Menu } from "lucide-react";
import { authService } from "@/services/authService";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

const NOTIFICATION_COUNT = 4;

interface TopBarProps {
  onMobileMenuToggle?: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
}

export function TopBar({ onMobileMenuToggle, darkMode, onToggleDark }: TopBarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const user = authService.getCurrentUser();
  const tenants = authService.getTenants();
  const currentTenant = authService.getCurrentTenant();
  const navigate = useNavigate();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/query?q=${encodeURIComponent(searchQuery)}`);
    }
  };

  const handleLogout = async () => {
    await authService.logout();
    navigate("/login");
  };

  return (
    <header className="h-14 border-b border-border bg-background/95 backdrop-blur-sm sticky top-0 z-30 flex items-center px-4 gap-4">
      {/* Mobile menu */}
      <Button variant="ghost" size="icon" className="md:hidden" onClick={onMobileMenuToggle}>
        <Menu className="h-4 w-4" />
      </Button>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex-1 max-w-xl">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search knowledge, ask a question..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 h-9 rounded-lg bg-muted border-0 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-shadow"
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
            <Button variant="outline" size="sm" className="h-8 gap-1.5 hidden sm:flex text-xs">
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
                onClick={() => authService.switchTenant(t.tenant_id)}
                className={cn("text-sm", t.tenant_id === currentTenant.tenant_id && "font-medium text-primary")}
              >
                {t.name}
                <span className="ml-auto text-xs text-muted-foreground">{t.plan}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Dark mode toggle */}
        <Button variant="ghost" size="icon" onClick={onToggleDark} className="h-8 w-8">
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>

        {/* Notifications */}
        <Button variant="ghost" size="icon" className="h-8 w-8 relative">
          <Bell className="h-4 w-4" />
          {NOTIFICATION_COUNT > 0 && (
            <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-confidence-low text-white text-[10px] font-bold flex items-center justify-center">
              {NOTIFICATION_COUNT}
            </span>
          )}
        </Button>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-muted transition-colors">
              <div className="w-7 h-7 rounded-full bg-gradient-primary flex items-center justify-center">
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
            {!authService.isAuthenticated() ? null : authService.getAllUsers().map((u) => (
              <DropdownMenuItem key={u.user_id} onClick={() => authService.switchUser(u.user_id)} className="text-sm">
                <div className="w-5 h-5 rounded-full bg-gradient-primary flex items-center justify-center mr-2">
                  <span className="text-[10px] font-bold text-white">{u.name[0]}</span>
                </div>
                {u.name}
                {u.user_id === user.user_id && <span className="ml-auto text-xs text-primary">Active</span>}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/settings")} className="text-sm">Settings</DropdownMenuItem>
            <DropdownMenuItem onClick={handleLogout} className="text-sm text-red-500">Logout</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
