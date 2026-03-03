import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard, Database, Search, MessageSquare, Shield, Settings, ChevronLeft, ChevronRight, Zap,
} from "lucide-react";
import { authService } from "@/services/authService";
import { TrustBadge } from "@/components/shared/TrustBadge";

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const location = useLocation();
  const user = authService.getCurrentUser();
  const normalizedRole = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
  const prefix = normalizedRole === "author" ? "/author" : "/reader";
  const navItems =
    normalizedRole === "author"
      ? [
          { to: `${prefix}/dashboard`, icon: LayoutDashboard, label: "Dashboard", end: true },
          { to: `${prefix}/knowledgebases`, icon: Database, label: "Knowledgebases" },
          { to: `${prefix}/community`, icon: MessageSquare, label: "Community" },
          { to: `${prefix}/trust`, icon: Shield, label: "Trust & Reputation" },
          { to: `${prefix}/settings`, icon: Settings, label: "Settings" },
        ]
      : [
          { to: `${prefix}/feed`, icon: Database, label: "Knowledge Feed", end: true },
          { to: `${prefix}/dashboard`, icon: LayoutDashboard, label: "Dashboard" },
          { to: `${prefix}/query`, icon: Search, label: "Query Studio" },
          { to: `${prefix}/community`, icon: MessageSquare, label: "Community" },
          { to: `${prefix}/settings`, icon: Settings, label: "Settings" },
        ];

  return (
    <aside
      className={cn(
        "h-screen flex flex-col bg-sidebar/85 backdrop-blur-md border-r border-sidebar-border transition-all duration-300 ease-in-out sticky top-0 shadow-sm",
        collapsed ? "w-[64px]" : "w-[240px]"
      )}
    >
      {/* Logo */}
      <div className={cn("flex items-center border-b border-sidebar-border", collapsed ? "px-3 py-4 justify-center" : "px-5 py-4")}>
        <div className="w-8 h-8 rounded-xl bg-gradient-primary flex items-center justify-center shrink-0 shadow-primary">
          <Zap className="h-4 w-4 text-white" />
        </div>
        {!collapsed && (
          <div className="ml-3 overflow-hidden">
            <p className="text-sm font-bold text-foreground leading-none">Expertease</p>
            <p className="text-xs text-muted-foreground mt-0.5">Knowledge Execution</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.end
            ? location.pathname === item.to
            : location.pathname.startsWith(item.to);

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={cn(
                "flex items-center rounded-xl transition-all duration-150 group border border-transparent",
                collapsed ? "px-2 py-2.5 justify-center" : "px-3 py-2.5 gap-3",
                isActive
                  ? "bg-sidebar-accent text-sidebar-primary font-medium border-sidebar-border/70 shadow-sm"
                  : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground hover:border-sidebar-border/40"
              )}
              title={collapsed ? item.label : undefined}
            >
              <Icon
                className={cn(
                  "h-4.5 w-4.5 shrink-0",
                  isActive ? "text-sidebar-primary" : "text-muted-foreground group-hover:text-sidebar-foreground"
                )}
                style={{ height: "1.125rem", width: "1.125rem" }}
              />
              {!collapsed && (
                <span className="text-sm truncate">{item.label}</span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* User */}
      <div className={cn("border-t border-sidebar-border p-3", collapsed ? "flex justify-center" : "")}>
        {collapsed ? (
          <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center shadow-primary">
            <span className="text-xs font-bold text-white">{user.name[0]}</span>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center shrink-0 shadow-primary">
              <span className="text-xs font-bold text-white">{user.name[0]}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-sidebar-foreground truncate">{user.name}</p>
              <TrustBadge tier={user.trust_tier} size="sm" />
            </div>
          </div>
        )}
      </div>

      {/* Collapse toggle */}
      <button
        onClick={onToggle}
        className="absolute -right-3 top-20 w-6 h-6 rounded-full border border-sidebar-border bg-sidebar flex items-center justify-center hover:bg-sidebar-accent transition-colors shadow-md"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <ChevronRight className="h-3 w-3 text-muted-foreground" /> : <ChevronLeft className="h-3 w-3 text-muted-foreground" />}
      </button>
    </aside>
  );
}
