import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, BookOpen, User } from "lucide-react";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Knowledgebase } from "@/types";
import { SkeletonList } from "@/components/shared/StateComponents";

type TenantInfo = { tenant_id: string; name: string; domain: string; plan: string; kb_count: number };

export default function PublicTenantPage() {
  const { tenant_id } = useParams<{ tenant_id: string }>();
  const navigate = useNavigate();
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenant_id) {
      setLoading(false);
      return;
    }
    Promise.all([
      knowledgebaseService.getPublicTenants(),
      knowledgebaseService.getPublicKnowledgebases(),
    ])
      .then(([tenants, allKbs]) => {
        const found = (tenants as TenantInfo[]).find((t) => t.tenant_id === tenant_id);
        if (found) setTenant(found);
        else setTenant({ tenant_id, name: "Channel", domain: "", plan: "", kb_count: 0 });
        const byTenant = allKbs.filter((kb) => String(kb.tenant_id) === tenant_id);
        setKbs(byTenant);
      })
      .catch(() => {
        setTenant(tenant_id ? { tenant_id, name: "Channel", domain: "", plan: "", kb_count: 0 } : null);
        setKbs([]);
      })
      .finally(() => setLoading(false));
  }, [tenant_id]);

  if (!tenant_id) {
    return (
      <div className="min-h-screen bg-background p-6">
        <p className="text-sm text-muted-foreground">Invalid channel.</p>
        <Link to="/" className="text-sm text-primary mt-2 inline-block">Back to home</Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-6 max-w-4xl mx-auto">
        <SkeletonList count={6} />
      </div>
    );
  }

  const ownerId = kbs[0]?.owner_id;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="max-w-4xl mx-auto flex items-center justify-between h-14 px-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <Link to="/" className="text-sm font-medium text-foreground">ExpertEase</Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Tenant header */}
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <h1 className="text-xl font-semibold">{tenant?.name ?? "Channel"}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {tenant?.domain && <span>{tenant.domain}</span>}
            {tenant?.domain && tenant?.plan && " · "}
            {tenant?.plan && <span className="capitalize">{tenant.plan}</span>}
            {!tenant?.domain && !tenant?.plan && "Public channel"}
          </p>
          <p className="text-sm text-muted-foreground mt-1">{tenant?.kb_count ?? kbs.length} knowledgebases</p>
          {ownerId && (
            <button
              type="button"
              onClick={() => navigate(`/public/authors/${ownerId}`)}
              className="inline-flex items-center gap-1.5 mt-3 text-sm text-primary hover:underline"
            >
              <User className="h-4 w-4" /> View owner profile
            </button>
          )}
        </div>

        {/* KBs in this tenant */}
        <div>
          <h2 className="text-lg font-semibold mb-4">Knowledgebases</h2>
          {kbs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No public knowledgebases in this channel yet.</p>
          ) : (
            <div className="space-y-3">
              {kbs.map((kb) => (
                <button
                  key={kb.kb_id}
                  type="button"
                  onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
                  className="w-full rounded-xl border bg-card p-4 text-left shadow-sm hover:border-primary/40 hover:bg-primary/5 transition-colors flex items-center gap-3"
                >
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <BookOpen className="h-5 w-5 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{kb.name}</p>
                    <p className="text-sm text-muted-foreground line-clamp-1">{kb.description || kb.domain}</p>
                    <p className="text-xs text-muted-foreground mt-1">{kb.doc_count ?? 0} docs · {kb.query_count ?? 0} queries</p>
                  </div>
                  <span className="text-xs font-medium text-primary shrink-0">View</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pt-4 border-t">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">Back to home</Link>
        </div>
      </main>
    </div>
  );
}
