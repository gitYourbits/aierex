import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { authService } from "@/services/authService";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  User,
  Building,
  Info,
  Shield,
  Lock,
  Bell,
  Eye,
  Palette,
  MessageCircle,
  Layers,
  PenLine,
} from "lucide-react";
import { ProfileFieldsForm } from "@/components/profile/ProfileFieldsForm";
import { useAuth } from "@/hooks/useAuth";
import { usePublisherApplicationMine } from "@/hooks/usePublisherApplicationMine";
import { useTheme } from "@/lib/theme";
import { useToast } from "@/hooks/use-toast";

type SectionId =
  | "profile"
  | "authorship"
  | "account"
  | "security"
  | "notifications"
  | "privacy"
  | "theme"
  | "chat"
  | "content"
  | "channel";

const NAV: { id: SectionId; label: string; icon: React.ElementType }[] = [
  { id: "profile", label: "Profile", icon: User },
  { id: "authorship", label: "Authorship", icon: PenLine },
  { id: "account", label: "Account", icon: Shield },
  { id: "security", label: "Security", icon: Lock },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "privacy", label: "Privacy", icon: Eye },
  { id: "theme", label: "Theme", icon: Palette },
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "content", label: "Content", icon: Layers },
  { id: "channel", label: "Your channel", icon: Building },
];

function PlaceholderSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-medium text-foreground">{title}</h2>
      <Alert className="border-muted bg-muted/20">
        <Info className="h-4 w-4 text-muted-foreground" />
        <AlertTitle className="text-foreground">Coming soon</AlertTitle>
        <AlertDescription className="text-muted-foreground">{children}</AlertDescription>
      </Alert>
    </div>
  );
}

export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const section = (searchParams.get("section") as SectionId) || "profile";
  const active: SectionId = NAV.some((n) => n.id === section) ? section : "profile";
  const { user, isAdmin } = useAuth();
  const { application: publisherApplication } = usePublisherApplicationMine(Boolean(!user.author_opted_in && !isAdmin));
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const [optBusy, setOptBusy] = useState(false);

  useEffect(() => {
    if (!searchParams.get("section")) {
      setSearchParams({ section: "profile" }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const setSection = (id: SectionId) => setSearchParams({ section: id });

  const onAuthorOptIn = async () => {
    setOptBusy(true);
    try {
      await authService.authorOptIn();
      toast({
        title: "You're an author",
        description: "Publisher workspace is now available. This choice is permanent for your account.",
      });
    } catch (e) {
      toast({
        title: "Could not complete opt-in",
        description: e instanceof Error ? e.message : "Request failed.",
        variant: "destructive",
      });
    } finally {
      setOptBusy(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-medium text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Account, authorship, channel, and preferences.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-8">
        <nav
          className="lg:w-52 shrink-0 flex flex-row lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0"
          aria-label="Settings sections"
        >
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors text-left",
                active === id
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4 shrink-0 opacity-80" />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex-1 min-w-0 space-y-6">
          {active === "profile" && (
            <div className="rounded-xl border border-border bg-card p-5 md:p-6 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <span className="text-xl font-medium text-primary">{(user.name ?? "U")[0].toUpperCase()}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground truncate">{user.name}</p>
                  <p className="text-sm text-muted-foreground truncate">{user.email}</p>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <AuthorReputationSubline score={user.reputation_score} />
                    <span className="text-xs text-muted-foreground capitalize">{user.role}</span>
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild className="shrink-0 self-start">
                  <Link to="/profile">Open profile page</Link>
                </Button>
              </div>
              <ProfileFieldsForm title="Profile settings" />
            </div>
          )}

          {active === "authorship" && (
            <div className="rounded-xl border border-border bg-card p-5 md:p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-medium text-foreground">Publishing</h2>
              <p className="text-sm text-muted-foreground">
                Everyone joins as a reader. Becoming a publisher is a{" "}
                <span className="text-foreground font-medium">one-time, permanent</span> choice: it unlocks Publisher
                Studio (desks, publisher discussions, trust tools) and a public publisher profile that anyone on the
                platform can open.
              </p>
              {user.author_opted_in ? (
                <Alert className="border-border bg-muted/30">
                  <PenLine className="h-4 w-4" />
                  <AlertTitle className="text-foreground">Publisher status locked</AlertTitle>
                  <AlertDescription className="text-muted-foreground space-y-2">
                    <p>
                      You are registered as a publisher
                      {user.author_opted_in_at ? ` since ${String(user.author_opted_in_at).slice(0, 10)}` : ""}.
                      This cannot be reversed from the product UI.
                    </p>
                    <Button variant="secondary" size="sm" asChild>
                      <Link to={`/public/authors/${user.user_id}`} target="_blank" rel="noreferrer">
                        View public publisher page
                      </Link>
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : isAdmin ? (
                <div className="space-y-3">
                  <Alert className="border-border bg-muted/25">
                    <AlertTitle className="text-foreground font-medium">Team account</AlertTitle>
                    <AlertDescription className="text-muted-foreground">
                      Administrator accounts can enable publisher workspace directly without a public application.
                    </AlertDescription>
                  </Alert>
                  <Button type="button" onClick={onAuthorOptIn} disabled={optBusy}>
                    {optBusy ? "Updating…" : "Enable publisher workspace"}
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Submit a short qualification questionnaire. Our team reviews every request; once approved, your
                    account permanently unlocks publisher workspace and your public publisher profile.
                  </p>
                  <Button type="button" asChild>
                    <Link to="/publisher">
                      {publisherApplication ? "Open publisher application" : "Start qualification questionnaire"}
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          )}

          {active === "account" && (
            <div className="rounded-xl border border-border bg-card p-5 md:p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-medium text-foreground">Account</h2>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between gap-4 py-3 border-b border-border">
                  <span className="text-muted-foreground">Email</span>
                  <span className="text-foreground font-medium truncate">{user.email}</span>
                </div>
                <div className="flex justify-between gap-4 py-3 border-b border-border">
                  <span className="text-muted-foreground">User ID</span>
                  <span className="text-xs font-mono text-foreground truncate">{user.user_id}</span>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <span className="text-muted-foreground">Role</span>
                  <span className="text-foreground capitalize">{user.role}</span>
                </div>
              </div>
              <PlaceholderSection title="Email & identity">
                Email change, verification, and linked accounts will be added when backend endpoints are ready.
              </PlaceholderSection>
            </div>
          )}

          {active === "security" && (
            <PlaceholderSection title="Security">
              Password change, sessions, and two-factor authentication are planned; not yet wired to the API.
            </PlaceholderSection>
          )}

          {active === "notifications" && (
            <PlaceholderSection title="Notifications">
              Notification channels and digest preferences will connect to the backend when available.
            </PlaceholderSection>
          )}

          {active === "privacy" && (
            <PlaceholderSection title="Privacy">
              Visibility controls and data export will be added in a future release.
            </PlaceholderSection>
          )}

          {active === "theme" && (
            <div className="rounded-xl border border-border bg-card p-5 md:p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-medium text-foreground">Theme</h2>
              <p className="text-sm text-muted-foreground">
                Same as the sun/moon control in the top bar. Stored in this browser.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={theme === "light" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTheme("light")}
                >
                  Light
                </Button>
                <Button
                  type="button"
                  variant={theme === "dark" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTheme("dark")}
                >
                  Dark
                </Button>
              </div>
            </div>
          )}

          {active === "chat" && (
            <PlaceholderSection title="Chat">
              Default assistant mode, retention, and chat notifications will be configurable here later.
            </PlaceholderSection>
          )}

          {active === "content" && (
            <PlaceholderSection title="Content">
              Feed ranking, muted topics, and content filters will live here when supported by the API.
            </PlaceholderSection>
          )}

          {active === "channel" && (
            <div className="rounded-xl border border-border bg-card p-5 md:p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-medium text-foreground">Your channel</h2>
              <p className="text-sm text-muted-foreground">
                Your account is your channel: knowledgebases you create and their trust/reputation belong to you. Readers
                subscribe to <span className="text-foreground font-medium">you</span> as an author (after you opt in),
                not to a separate workspace. There is nothing to switch here.
              </p>
              <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm">
                <p className="text-muted-foreground">
                  <span className="text-foreground font-medium">{authService.getCurrentTenant().name}</span>
                  <span className="block text-xs mt-1 font-mono text-muted-foreground">
                    Channel id: {user.user_id}
                  </span>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
