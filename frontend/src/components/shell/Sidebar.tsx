import { LayoutDashboard, Database, MessageSquare, Shield, Settings, Rss, Zap, Compass } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { TrustBadge } from "@/components/shared/TrustBadge";
import {
  Sidebar as SidebarPrimitive,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";

const authorNav = [
  { title: "Dashboard", url: "/author/dashboard", icon: LayoutDashboard, end: true },
  { title: "Explore", url: "/author/explore", icon: Compass },
  { title: "Knowledgebases", url: "/author/knowledgebases", icon: Database },
  { title: "Community", url: "/author/community", icon: MessageSquare },
  { title: "Trust & Reputation", url: "/author/trust", icon: Shield },
  { title: "Settings", url: "/author/settings", icon: Settings },
];

const readerNav = [
  { title: "Knowledge Feed", url: "/reader/feed", icon: Rss, end: true },
  { title: "Dashboard", url: "/reader/dashboard", icon: LayoutDashboard },
  { title: "Community", url: "/reader/community", icon: MessageSquare },
  { title: "Settings", url: "/reader/settings", icon: Settings },
];

export function Sidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { user, role } = useAuth();

  const navItems = role === "reader" ? readerNav : authorNav;

  return (
    <SidebarPrimitive collapsible="icon" className="border-r border-sidebar-border bg-sidebar/95 backdrop-blur-md">
      <SidebarContent className="scrollbar-thin">
        <SidebarGroup className="pt-3">
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-primary flex items-center justify-center shrink-0 shadow-primary">
              <Zap className="h-4 w-4 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold text-sidebar-foreground leading-none">Expertease</p>
                <p className="text-xs text-muted-foreground mt-1">Knowledge Execution</p>
              </div>
            )}
          </div>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>{!collapsed && <span>{role === "reader" ? "Reader" : "Author"}</span>}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild tooltip={collapsed ? item.title : undefined}>
                    <NavLink
                      to={item.url}
                      end={item.end}
                      className="hover:bg-sidebar-accent/50 transition-colors"
                      activeClassName="bg-sidebar-accent text-foreground font-medium"
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <div className="mx-2 rounded-xl border border-sidebar-border/70 bg-background/40 p-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center shrink-0 shadow-primary">
              <span className="text-xs font-bold text-white">{user.name?.[0] ?? "U"}</span>
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-sidebar-foreground truncate">{user.name}</p>
                <TrustBadge tier={user.trust_tier} score={user.reputation_score} size="sm" showScore />
              </div>
            )}
          </div>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </SidebarPrimitive>
  );
}
