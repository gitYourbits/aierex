import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { publisherApplicationService, type PublisherApplicationRecord } from "@/services/publisherApplicationService";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function statusBadgeClass(status: string) {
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

export function PublisherApplicationReviewCard({
  row,
  onDone,
  allowActions,
}: {
  row: PublisherApplicationRecord;
  onDone: () => void;
  /** When false, show read-only summary (e.g. approved / rejected archive). */
  allowActions: boolean;
}) {
  const { toast } = useToast();
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | "clarify" | null>(null);

  const run = async (action: "approve" | "reject" | "clarify") => {
    setBusy(action);
    try {
      await publisherApplicationService.adminReview(row.application_id, action, remarks.trim());
      toast({ title: "Updated", description: "Application status saved." });
      onDone();
      setRemarks("");
    } catch (e) {
      toast({
        title: "Action failed",
        description: e instanceof Error ? e.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  const spin = <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />;
  const answers = row.answers ?? {};

  return (
    <Card className="border-border/80 bg-card/90 shadow-sm">
      <CardHeader className="space-y-1 pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base font-medium">{row.applicant_name || row.user_id}</CardTitle>
            <CardDescription className="text-xs">{row.applicant_email || row.user_id}</CardDescription>
          </div>
          <Badge variant="outline" className={cn("font-normal capitalize", statusBadgeClass(row.status))}>
            {String(row.status).replace(/_/g, " ")}
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Submitted {row.created_at ? new Date(row.created_at).toLocaleString() : "—"}
        </p>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid gap-2 rounded-lg border border-border/60 bg-muted/20 p-3 text-xs leading-relaxed max-h-48 overflow-y-auto">
          {Object.entries(answers).map(([k, v]) => (
            <div key={k}>
              <span className="font-medium text-foreground/90">{k.replace(/_/g, " ")}: </span>
              <span className="text-muted-foreground whitespace-pre-wrap">{String(v)}</span>
            </div>
          ))}
        </div>
        {row.admin_remarks ? (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Last remarks: </span>
            {row.admin_remarks}
          </p>
        ) : null}

        {allowActions ? (
          <>
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                Remarks (optional for approve; recommended for reject or clarify)
              </label>
              <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} className="text-sm" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy !== null} onClick={() => run("approve")} className="gap-1.5">
                {busy === "approve" ? spin : null}
                Approve
              </Button>
              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => run("clarify")} className="gap-1.5">
                {busy === "clarify" ? spin : null}
                Request clarification
              </Button>
              <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => run("reject")} className="gap-1.5">
                {busy === "reject" ? spin : null}
                Reject
              </Button>
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground italic">No further actions — record kept for audit.</p>
        )}
      </CardContent>
    </Card>
  );
}
