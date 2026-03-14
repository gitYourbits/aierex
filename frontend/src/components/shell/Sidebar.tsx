import { LayoutDashboard, Database, Users, Shield, Settings, Rss, ChevronDown, Compass } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { TrustBadge } from "@/components/shared/TrustBadge";
import {
  Sidebar as SidebarPrimitive,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";

const authorNav = [
  { title: "Dashboard", url: "/author/dashboard", icon: LayoutDashboard, end: true },
  { title: "Explore", url: "/author/explore", icon: Compass },
  { title: "Knowledgebases", url: "/author/knowledgebases", icon: Database },
  { title: "Community", url: "/author/community", icon: Users },
  { title: "Trust & Reputation", url: "/author/trust", icon: Shield },
  { title: "Settings", url: "/author/settings", icon: Settings },
];

const readerNav = [
  { title: "Knowledge Feed", url: "/reader/feed", icon: Rss, end: true },
  { title: "Dashboard", url: "/reader/dashboard", icon: LayoutDashboard },
  { title: "Community", url: "/reader/community", icon: Users },
  { title: "Settings", url: "/reader/settings", icon: Settings },
];

export function Sidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { user, role } = useAuth();

  const navItems = role === "reader" ? readerNav : authorNav;

  return (
    <SidebarPrimitive collapsible="icon" className="border-r">
      <SidebarContent className="scrollbar-thin">
        <SidebarGroup>
          <SidebarGroupLabel>
            {!collapsed && <span>{role === "reader" ? "Reader" : "Author"}</span>}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild>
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

        {!collapsed && user && (
          <div className="mt-auto border-t p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground/10">
                <span className="text-xs font-medium">{user.name?.charAt(0)?.toUpperCase() || "U"}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{user.name}</p>
                <TrustBadge score={user.reputation_score} tier={user.trust_tier} />
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
          </div>
        )}
      </SidebarContent>
    </SidebarPrimitive>
  );
}
