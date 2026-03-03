import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";

type TenantRow = { tenant_id: string; name: string; domain: string; plan: string; kb_count: number };

export default function ExploreTenantsPage() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    knowledgebaseService
      .getPublicTenants()
      .then(setTenants)
      .catch(() => setTenants([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-5xl px-6 py-12 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Explore Tenants</h1>
          <Link to="/" className="text-sm text-primary underline">
            Back
          </Link>
        </div>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading tenants...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tenants.map((tenant) => (
              <article key={tenant.tenant_id} className="rounded-xl border bg-card p-5 card-hover">
                <h2 className="font-semibold">{tenant.name}</h2>
                <p className="text-sm text-muted-foreground mt-1">{tenant.domain || "No domain specified"}</p>
                <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                  <span>{tenant.kb_count} KBs</span>
                  <span className="capitalize">{tenant.plan}</span>
                </div>
              </article>
            ))}
            {tenants.length === 0 && <p className="text-sm text-muted-foreground">No tenants available yet.</p>}
          </div>
        )}
      </main>
    </div>
  );
}
