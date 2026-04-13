import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { usePublisherApplicationMine } from "@/hooks/usePublisherApplicationMine";
import { authService } from "@/services/authService";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Sparkles,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { PublisherApplicationStatus } from "@/services/publisherApplicationService";

function statusBadgeClass(status: PublisherApplicationStatus) {
  switch (status) {
    case "pending":
      return "bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/30";
    case "approved":
      return "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/30";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/25";
    case "clarification_requested":
      return "bg-sky-500/15 text-sky-900 dark:text-sky-100 border-sky-500/25";
    default:
      return "bg-muted text-muted-foreground";
  }
}

function formatStatusLabel(status: PublisherApplicationStatus): string {
  return String(status).replace(/_/g, " ");
}

export default function PublisherStudioHubPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [sessionBusy, setSessionBusy] = useState(false);

  const canStudio = authService.canAccessAuthorStudio();
  const { application, loading, refetch } = usePublisherApplicationMine(!canStudio);

  useEffect(() => {
    if (canStudio) return;
    const t = window.setInterval(() => {
      void refetch();
    }, 60000);
    return () => window.clearInterval(t);
  }, [canStudio, refetch]);

  const onRefreshSession = async () => {
    setSessionBusy(true);
    try {
      await authService.bootstrap();
      toast({ title: "Session updated", description: "Your account details were refreshed." });
      if (authService.canAccessAuthorStudio()) {
        navigate("/knowledgebases", { replace: true });
      }
    } catch {
      toast({ title: "Could not refresh", description: "Try again or sign out and back in.", variant: "destructive" });
    } finally {
      setSessionBusy(false);
    }
  };

  if (canStudio) {
    return <Navigate to="/knowledgebases" replace />;
  }

  if (loading || application === undefined) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        Loading…
      </div>
    );
  }

  if (!application) {
    return <Navigate to="/apply/publisher" replace />;
  }

  const st = application.status;

  if (st === "approved" && !authService.canAccessAuthorStudio()) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 space-y-6">
        <Card className="border-border/80 bg-card/90 shadow-sm">
          <CardHeader className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-8 w-8" aria-hidden />
              <CardTitle className="text-xl">Application approved</CardTitle>
            </div>
            <CardDescription>
              Your publisher access is ready. Refresh your session if Desks and publisher navigation don&apos;t appear yet.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button className="w-full gap-2" onClick={() => void onRefreshSession()} disabled={sessionBusy}>
              {sessionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              Refresh session &amp; continue
            </Button>
            <Button variant="outline" className="w-full" asChild>
              <Link to="/home">Back to Home</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:py-10 space-y-8">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-6 w-6 text-primary shrink-0" aria-hidden />
          <h1 className="text-2xl font-medium tracking-tight text-foreground">Publisher workspace</h1>
        </div>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Your application is being handled by our team. When you&apos;re approved, Desks, publisher discussions, and trust
          tools unlock here automatically.
        </p>
      </header>

      <Card className="border-border/80 bg-card/90 shadow-sm">
        <CardHeader className="space-y-3 pb-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="text-lg font-medium">Application status</CardTitle>
              <CardDescription className="text-xs mt-1">
                Submitted {application.created_at ? new Date(application.created_at).toLocaleString() : "—"}
                {application.updated_at && application.updated_at !== application.created_at ? (
                  <> · Updated {new Date(application.updated_at).toLocaleString()}</>
                ) : null}
              </CardDescription>
            </div>
            <Badge variant="outline" className={cn("font-normal capitalize shrink-0", statusBadgeClass(st))}>
              {formatStatusLabel(st)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {st === "pending" ? (
            <Alert className="border-amber-500/25 bg-amber-500/5">
              <Clock className="h-4 w-4 text-amber-700 dark:text-amber-300" />
              <AlertTitle className="text-foreground">Under review</AlertTitle>
              <AlertDescription className="text-muted-foreground leading-relaxed">
                We&apos;re reviewing your responses. You don&apos;t need to do anything right now—we&apos;ll update this
                page when there&apos;s news. You can keep using the rest of the platform as a reader.
              </AlertDescription>
            </Alert>
          ) : null}

          {st === "clarification_requested" ? (
            <div className="space-y-4">
              <Alert className="border-sky-500/30 bg-sky-500/5">
                <HelpCircle className="h-4 w-4 text-sky-700 dark:text-sky-300" />
                <AlertTitle className="text-foreground">Clarification requested</AlertTitle>
                <AlertDescription className="text-muted-foreground leading-relaxed space-y-2">
                  <p>
                    We need a bit more detail before we can finish your review. Please read the team note below, update
                    your answers where needed, and resubmit. Your application will return to the review queue.
                  </p>
                </AlertDescription>
              </Alert>

              {application.admin_remarks ? (
                <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.06] dark:bg-sky-950/25 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-sky-900 dark:text-sky-100">
                    <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
                    Message from the team
                  </div>
                  <p className="text-sm text-foreground/95 whitespace-pre-wrap leading-relaxed">{application.admin_remarks}</p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No additional note was attached—please refine your answers using the questionnaire and resubmit.
                </p>
              )}

              <Separator />

              <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">Ready to update your responses?</p>
                <Button asChild className="gap-2 shrink-0">
                  <Link to="/apply/publisher">
                    Update and resubmit
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}

          {st === "rejected" ? (
            <div className="space-y-4">
              <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
                <XCircle className="h-4 w-4" />
                <AlertTitle>Application not approved</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p className="leading-relaxed">
                    This decision is recorded on your account. You may submit a new application if your situation changes.
                  </p>
                </AlertDescription>
              </Alert>
              {application.admin_remarks ? (
                <div className="rounded-lg border border-border/80 bg-muted/20 p-3 space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Team note</p>
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">{application.admin_remarks}</p>
                </div>
              ) : null}
              <Button asChild variant="secondary">
                <Link to="/apply/publisher">Submit a new application</Link>
              </Button>
            </div>
          ) : null}

          {st === "pending" && application.admin_remarks ? (
            <div className="rounded-lg border border-border/60 bg-muted/15 p-3 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Latest note</p>
              <p className="text-sm text-foreground/90 whitespace-pre-wrap">{application.admin_remarks}</p>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" asChild>
              <Link to="/home">Home</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/settings?section=authorship">Publishing settings</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
