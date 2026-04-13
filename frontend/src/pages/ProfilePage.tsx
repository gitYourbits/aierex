import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Settings, Shield, FileText, Bookmark, Calendar } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { AuthorReputationSubline } from "@/components/shared/AuthorReputationSubline";
import { ProfileFieldsForm } from "@/components/profile/ProfileFieldsForm";
import { ReaderPreferencesForm } from "@/components/profile/ReaderPreferencesForm";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { subscriptionService } from "@/services/subscriptionService";
import { cn } from "@/lib/utils";
import { PLATFORM_NAME } from "@/constants/branding";
import { resolveMediaUrl } from "@/utils/mediaUrl";

function StatCard({
  icon: Icon,
  value,
  label,
}: {
  icon: React.ElementType;
  value: string | number;
  label: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm text-center">
      <div className="flex justify-center text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <p className="text-2xl font-medium mt-2 text-foreground tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
    </div>
  );
}

export default function ProfilePage() {
  const { user, isAuthor } = useAuth();
  const [kbCount, setKbCount] = useState<number | null>(null);
  /** Same count as Personal → Subscriptions (`GET /api/subscriptions`). */
  const [subscriptionCount, setSubscriptionCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      knowledgebaseService.list({ scope: "owned" }).catch(() => []),
      subscriptionService.list().catch(() => []),
    ]).then(([kbs, subs]) => {
      if (!cancelled) {
        setKbCount(kbs.length);
        setSubscriptionCount(subs.length);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user.user_id]);

  const trustScore = Math.round(user.reputation_score ?? 0);
  const joined = user.created_at ? String(user.created_at).slice(0, 10) : "—";
  const initials = (user.name ?? "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-8">
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="h-28 bg-muted/80" />
        <div className="px-4 md:px-6 pb-6 -mt-10 flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="h-24 w-24 rounded-full border-4 border-background bg-primary/15 flex items-center justify-center text-xl font-medium text-foreground shrink-0 overflow-hidden">
            {resolveMediaUrl(user.avatar_url) ? (
              <img src={resolveMediaUrl(user.avatar_url)} alt="" className="h-full w-full object-cover" />
            ) : (
              initials
            )}
          </div>
          <div className="flex-1 min-w-0 pt-2 sm:pb-1">
            <h1 className="text-2xl font-medium text-foreground truncate">{user.name}</h1>
            <AuthorReputationSubline score={user.reputation_score} className="mt-2" />
            <p className="text-sm text-muted-foreground mt-2 line-clamp-2">
              {user.bio?.trim() || "Add a short bio so others know what you focus on."}
            </p>
            {user.location?.trim() ? (
              <p className="text-xs text-muted-foreground mt-1">{user.location}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button variant="outline" size="sm" className="gap-2" asChild>
              <Link to="/settings?section=profile">
                <Settings className="h-4 w-4" />
                Settings
              </Link>
            </Button>
            {user.author_opted_in ? (
              <Button variant="secondary" size="sm" asChild>
                <Link to={`/public/authors/${user.user_id}`} target="_blank" rel="noreferrer">
                  View public profile
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard icon={Shield} value={trustScore} label="Trust score" />
        <StatCard icon={FileText} value={kbCount ?? "—"} label="Desks" />
        <StatCard icon={Bookmark} value={subscriptionCount ?? "—"} label="Subscriptions" />
        <StatCard icon={Calendar} value={joined} label="Joined" />
      </div>

      <div
        className={cn(
          "rounded-xl border bg-card p-5 md:p-6 shadow-sm space-y-4",
          "border-border",
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-medium text-foreground">Edit profile</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Display name, bio, and location are shown here and in{" "}
              <span className="text-foreground font-medium">Settings → Profile</span> for the same fields.
              {isAuthor && user.author_opted_in
                ? " They also appear on your public publisher page."
                : isAuthor
                  ? ` Opt in to publishing in Settings to publish a public publisher page on ${PLATFORM_NAME}.`
                  : ""}
            </p>
          </div>
        </div>
        <ProfileFieldsForm title="" />
      </div>

      <div
        className={cn(
          "rounded-xl border bg-card p-5 md:p-6 shadow-sm space-y-4",
          "border-border",
        )}
      >
        <ReaderPreferencesForm />
      </div>
    </div>
  );
}
