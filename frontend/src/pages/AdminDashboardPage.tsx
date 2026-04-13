import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { authService } from "@/services/authService";
import { AdminOperationsPanel } from "@/pages/AdminPage";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  publisherApplicationService,
  type PublisherApplicationRecord,
} from "@/services/publisherApplicationService";
import { PublisherApplicationReviewCard } from "@/components/admin/PublisherApplicationReviewCard";
import { useToast } from "@/hooks/use-toast";
import { BookOpen, Layers, Loader2, LogOut, MessageSquare, UserCircle } from "lucide-react";

function ApplicationSection({
  title,
  description,
  count,
  rows,
  emptyLabel,
  allowActions,
  onRefresh,
}: {
  title: string;
  description: string;
  count: number;
  rows: PublisherApplicationRecord[];
  emptyLabel: string;
  allowActions: boolean;
  onRefresh: () => void;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-base font-medium text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        </div>
        <Badge variant="secondary" className="font-normal shrink-0">
          {count}
        </Badge>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground rounded-xl border border-dashed bg-muted/15 px-4 py-6 text-center">
          {emptyLabel}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((row) => (
            <PublisherApplicationReviewCard key={row.application_id} row={row} onDone={onRefresh} allowActions={allowActions} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [rows, setRows] = useState<PublisherApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    publisherApplicationService
      .adminList()
      .then(setRows)
      .catch((e) => toast({ title: "Could not load requests", description: String(e), variant: "destructive" }))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const { pending, clarification, approved, rejected } = useMemo(() => {
    const pending = rows.filter((r) => r.status === "pending");
    const clarification = rows.filter((r) => r.status === "clarification_requested");
    const approved = rows.filter((r) => r.status === "approved");
    const rejected = rows.filter((r) => r.status === "rejected");
    return { pending, clarification, approved, rejected };
  }, [rows]);

  if (!authService.hasRole("admin")) {
    return <Navigate to="/home" replace />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 md:py-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">Team dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Internal tools — not linked from the public product shell.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card/60 px-3 py-2 text-sm">
            <UserCircle className="h-4 w-4 text-muted-foreground shrink-0" />
            <div className="min-w-0">
              <p className="font-medium text-foreground truncate max-w-[14rem]">{user.name}</p>
              <p className="text-xs text-muted-foreground truncate max-w-[14rem]">{user.email}</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={async () => {
              await authService.logout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOut className="h-4 w-4" />
            Log out
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-border/80 bg-card/90 shadow-sm transition-colors hover:bg-muted/20">
          <Link to="/knowledgebases/new" className="block p-5">
            <BookOpen className="h-5 w-5 text-primary mb-2" />
            <h2 className="font-medium text-foreground">Knowledge desks</h2>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">Create a desk (Information tag is applied automatically for team accounts).</p>
          </Link>
        </Card>
        <Card className="border-border/80 bg-card/90 shadow-sm transition-colors hover:bg-muted/20">
          <Link to="/threads" className="block p-5">
            <MessageSquare className="h-5 w-5 text-primary mb-2" />
            <h2 className="font-medium text-foreground">Experience desks &amp; community</h2>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">Open experience desks and community discussions.</p>
          </Link>
        </Card>
        <Card className="border-border/80 bg-card/90 shadow-sm transition-colors hover:bg-muted/20">
          <Link to="/community" className="block p-5">
            <Layers className="h-5 w-5 text-primary mb-2" />
            <h2 className="font-medium text-foreground">Community</h2>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">Browse platform-wide discussions.</p>
          </Link>
        </Card>
      </div>

      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium text-foreground">Publisher applications</h2>
          {!loading && rows.length > 0 ? (
            <Badge variant="outline" className="font-normal">
              {rows.length} total
            </Badge>
          ) : null}
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground flex items-center gap-2 py-8">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Loading applications…
          </p>
        ) : (
          <div className="space-y-10">
            <ApplicationSection
              title="Pending review"
              description="New submissions waiting for a first decision."
              count={pending.length}
              rows={pending}
              emptyLabel="No applications in this queue."
              allowActions
              onRefresh={load}
            />

            <Separator />

            <ApplicationSection
              title="Clarification needed"
              description="Applicants were asked to provide more detail; follow up on their resubmissions in Pending after they respond."
              count={clarification.length}
              rows={clarification}
              emptyLabel="No clarification requests at the moment."
              allowActions
              onRefresh={load}
            />

            <Separator />

            <ApplicationSection
              title="Approved"
              description="Successful applications — publisher access has been granted."
              count={approved.length}
              rows={approved}
              emptyLabel="No approved applications yet."
              allowActions={false}
              onRefresh={load}
            />

            <Separator />

            <ApplicationSection
              title="Rejected"
              description="Closed applications — record only; applicant may submit again later."
              count={rejected.length}
              rows={rejected}
              emptyLabel="No rejected applications."
              allowActions={false}
              onRefresh={load}
            />
          </div>
        )}
      </section>

      <Separator className="my-2" />

      <Tabs defaultValue="ops" className="w-full">
        <TabsList>
          <TabsTrigger value="ops">Platform operations</TabsTrigger>
        </TabsList>
        <TabsContent value="ops" className="mt-4 space-y-4">
          <p className="text-sm text-muted-foreground">Disputes, drift monitoring, and audit trail.</p>
          <AdminOperationsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
