import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  Home,
  History,
  MessageSquare,
  Bookmark,
  Heart,
  MessageCircle,
  Bell,
  Database,
  BarChart3,
  Shield,
  ChevronDown,
  ChevronRight,
  Info,
  FileText,
  PenLine,
  Wallet,
  Gauge,
  Coins,
  Landmark,
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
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
import { cn } from "@/lib/utils";
import { resolveMediaUrl } from "@/utils/mediaUrl";
import { categoryService } from "@/services/categoryService";
import { BUILTIN_CATEGORY_FALLBACK } from "@/constants/categories";
import { LABEL_PUBLISHER_WORKSPACE, PLATFORM_NAME } from "@/constants/branding";
import type { CategoryOption } from "@/types";
import { usePublisherApplicationMine } from "@/hooks/usePublisherApplicationMine";

type SectionKey = "browse" | "social" | "personal" | "billing" | "author" | "categories" | "publisherApp";

const sectionStateKey = "sidebar-sections";

function getStoredSections(): Record<SectionKey, boolean> {
  try {
    const raw = localStorage.getItem(sectionStateKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      return { browse: true, social: true, personal: true, billing: true, author: true, categories: true, publisherApp: true, ...parsed };
    }
  } catch {
    /* ignore */
  }
  return { browse: true, social: true, personal: true, billing: true, author: true, categories: true, publisherApp: true };
}

function setStoredSections(sections: Record<SectionKey, boolean>) {
  try {
    localStorage.setItem(sectionStateKey, JSON.stringify(sections));
  } catch {
    /* ignore */
  }
}

function CollapsibleSection({
  id,
  label,
  open,
  onToggle,
  children,
}: {
  id: SectionKey;
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <SidebarGroup>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground outline-none"
        aria-expanded={open}
      >
        {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
        <SidebarGroupLabel className="mb-0 p-0 font-medium">{label}</SidebarGroupLabel>
      </button>
      {open && <SidebarGroupContent>{children}</SidebarGroupContent>}
    </SidebarGroup>
  );
}

export function Sidebar() {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const closeMobileNav = () => {
    if (isMobile) setOpenMobile(false);
  };
  const { user, isAuthor, isAdmin } = useAuth();
  const { application: readerPublisherApp } = usePublisherApplicationMine(Boolean(user && !isAuthor && !isAdmin));
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [sections, setSections] = useState<Record<SectionKey, boolean>>(getStoredSections);
  const [categoryOptions, setCategoryOptions] = useState<CategoryOption[]>([]);

  useEffect(() => {
    categoryService
      .list()
      .then(setCategoryOptions)
      .catch(() => setCategoryOptions(BUILTIN_CATEGORY_FALLBACK));
  }, []);

  const toggle = (key: SectionKey) => {
    const next = { ...sections, [key]: !sections[key] };
    setSections(next);
    setStoredSections(next);
  };

  const reputation = Math.min(1, Math.max(0, (user?.reputation_score ?? 0) / 100));

  // Single source of truth: exactly one active id for the whole sidebar.
  const path = location.pathname;
  const sort = searchParams.get("sort") ?? null;
  const homeCategorySlug = (searchParams.get("category") ?? "").trim().toLowerCase();
  const activeId =
    path === "/about"
      ? "about"
      : path === "/terms"
        ? "terms"
        : path === "/home"
      ? sort === "history"
        ? "home:history"
        : "home"
      : path === "/threads"
        ? "threads"
        : path === "/discussions"
          ? "discussions"
          : path.startsWith("/community")
            ? "community"
            : path === "/notifications"
          ? "notifications"
          : path === "/subscriptions"
              ? "subscriptions"
              : path === "/likes"
                ? "likes"
                : path === "/saved"
                  ? "saved"
                  : path.startsWith("/chats")
                ? "chats"
                : path === "/billing/plans"
                  ? "billing:plans"
                  : path === "/billing/credits"
                    ? "billing:credits"
                    : path === "/billing/usage"
                      ? "billing:usage"
                : path === "/publisher"
        ? "publisher"
        : path === "/publisher/earnings"
          ? "publisher:earnings"
          : path === "/publisher/bank-account"
            ? "publisher:bank"
        : path.startsWith("/knowledgebases")
                  ? "knowledgebases"
                  : path === "/trust"
                    ? "trust"
                    : path === "/author/stats"
                      ? "author-stats"
                      : null;

  const link = (
    to: string,
    linkId: string | null,
    Icon: React.ElementType,
    label: string,
  ) => {
    const isActive = linkId !== null && activeId === linkId;
    return (
      <SidebarMenuItem>
        <SidebarMenuButton asChild>
          <NavLink
            to={to}
            end={false}
            onClick={closeMobileNav}
            className={cn(
              "transition-colors rounded-md",
              isActive
                ? "bg-sidebar-accent/60 border-l-2 border-sidebar-accent-foreground/50 text-sidebar-foreground font-medium"
                : "hover:!bg-sidebar-accent/40",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <SidebarPrimitive collapsible="icon" className="border-r">
      <SidebarContent>
        <div className={cn("flex items-center gap-2 p-3 border-b border-sidebar-border", collapsed ? "justify-center px-0" : "px-3")}>
          <Link
            to="/home"
            onClick={closeMobileNav}
            className={cn(
              "flex items-center gap-2.5 font-medium text-sidebar-foreground hover:text-sidebar-foreground/90 transition-colors",
              collapsed ? "p-2" : "min-w-0"
            )}
            aria-label={`${PLATFORM_NAME} home`}
          >
            <img
              src="/aierex_icon.png"
              alt=""
              aria-hidden
              className={cn(
                "shrink-0 object-contain dark:invert dark:brightness-110",
                collapsed
                  ? "h-10 w-10"
                  : "h-12 w-12 sm:h-[3.25rem] sm:w-[3.25rem]",
              )}
            />
            {!collapsed && <span className="truncate text-base">{PLATFORM_NAME}</span>}
          </Link>
        </div>
        <CollapsibleSection id="browse" label="Browse" open={sections.browse} onToggle={() => toggle("browse")}>
          <SidebarMenu>
            {link("/home", "home", Home, "Home")}
            {link("/home?sort=history", "home:history", History, "History")}
            {link("/about", "about", Info, "About")}
            {link("/terms", "terms", FileText, "Terms")}
          </SidebarMenu>
        </CollapsibleSection>

        <CollapsibleSection id="social" label="Social" open={sections.social} onToggle={() => toggle("social")}>
          <SidebarMenu>
            {link("/threads", "threads", MessageSquare, "Experience desks")}
            {link("/community", "community", MessageCircle, "Community")}
          </SidebarMenu>
        </CollapsibleSection>

        <CollapsibleSection id="personal" label="Personal" open={sections.personal} onToggle={() => toggle("personal")}>
          <SidebarMenu>
            {link("/notifications", "notifications", Bell, "Notifications")}
            {link("/subscriptions", "subscriptions", Bookmark, "Subscriptions")}
            {link("/likes", "likes", Heart, "Likes")}
            {link("/saved", "saved", Bookmark, "Saved")}
            {link("/chats", "chats", MessageCircle, "Chats")}
          </SidebarMenu>
        </CollapsibleSection>

        <CollapsibleSection id="billing" label="Billing" open={sections.billing} onToggle={() => toggle("billing")}>
          <SidebarMenu>
            {link("/billing/plans", "billing:plans", Wallet, "Plans")}
            {link("/billing/credits", "billing:credits", Coins, "Credits")}
            {link("/billing/usage", "billing:usage", Gauge, "Usage & monitoring")}
          </SidebarMenu>
        </CollapsibleSection>

        {!isAuthor && !isAdmin && readerPublisherApp ? (
          <CollapsibleSection id="publisherApp" label={LABEL_PUBLISHER_WORKSPACE} open={sections.publisherApp} onToggle={() => toggle("publisherApp")}>
            <SidebarMenu>
              {link("/publisher", "publisher", PenLine, "Your application")}
            </SidebarMenu>
          </CollapsibleSection>
        ) : null}

        {isAuthor ? (
          <CollapsibleSection id="author" label={LABEL_PUBLISHER_WORKSPACE} open={sections.author} onToggle={() => toggle("author")}>
            <SidebarMenu>
              {link("/knowledgebases", "knowledgebases", Database, "Desks")}
              {link("/discussions", "discussions", MessageCircle, "Publisher discussions")}
              {link("/publisher/earnings", "publisher:earnings", BarChart3, "Earnings")}
              {link("/publisher/bank-account", "publisher:bank", Landmark, "Bank account")}
              {link("/author/stats", "author-stats", BarChart3, "Stats")}
              {link("/trust", "trust", Shield, "Trust and reputation")}
            </SidebarMenu>
          </CollapsibleSection>
        ) : null}

        <CollapsibleSection id="categories" label="Categories" open={sections.categories} onToggle={() => toggle("categories")}>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild>
                <Link
                  to="/home"
                  onClick={closeMobileNav}
                  className={cn(
                    "transition-colors rounded-md",
                    location.pathname === "/home" && sort !== "history" && !homeCategorySlug
                      ? "bg-sidebar-accent/60 border-l-2 border-sidebar-accent-foreground/50 text-sidebar-foreground font-medium"
                      : "hover:!bg-sidebar-accent/40",
                  )}
                  title="All topics"
                >
                  {collapsed ? (
                    <span className="text-[10px] font-medium" aria-hidden>
                      ∅
                    </span>
                  ) : (
                    <span className="text-xs">All topics</span>
                  )}
                  {collapsed ? <span className="sr-only">All topics</span> : null}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            {(categoryOptions.length ? categoryOptions : BUILTIN_CATEGORY_FALLBACK).map((c) => {
              const catActive =
                location.pathname === "/home" && sort !== "history" && homeCategorySlug === c.slug.toLowerCase();
              return (
                <SidebarMenuItem key={c.slug}>
                  <SidebarMenuButton asChild>
                    <Link
                      to={`/home?category=${encodeURIComponent(c.slug)}`}
                      onClick={closeMobileNav}
                      className={cn(
                        "transition-colors rounded-md",
                        catActive
                          ? "bg-sidebar-accent/60 border-l-2 border-sidebar-accent-foreground/50 text-sidebar-foreground font-medium"
                          : "hover:!bg-sidebar-accent/40",
                      )}
                      title={c.label}
                    >
                      {collapsed ? (
                        <span className="text-[10px] font-medium uppercase" aria-hidden>
                          {c.label.charAt(0)}
                        </span>
                      ) : (
                        <span className="text-xs truncate">{c.label}</span>
                      )}
                      {collapsed ? <span className="sr-only">{c.label}</span> : null}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </CollapsibleSection>

        {user && (
          <div className={cn("mt-auto border-t p-3", collapsed && "flex flex-col items-center")}>
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground/10 overflow-hidden">
                {resolveMediaUrl(user.avatar_url) ? (
                  <img
                    src={resolveMediaUrl(user.avatar_url)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-medium">{user.name?.charAt(0)?.toUpperCase() || "U"}</span>
                )}
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user.name}</p>
                  <p className="text-xs text-muted-foreground">Reputation: {reputation.toFixed(2)}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </SidebarContent>
    </SidebarPrimitive>
  );
}
