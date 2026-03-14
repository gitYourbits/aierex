import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { SkeletonList } from "@/components/shared/StateComponents";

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
      <main className="max-w-4xl mx-auto px-4 py-8">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </Link>
        <h1 className="text-2xl font-bold mb-6">Explore Tenants</h1>
        {loading ? (
          <SkeletonList count={4} />
        ) : tenants.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tenants found.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {tenants.map((tenant) => (
              <div key={tenant.tenant_id} className="border rounded-lg p-4">
                <h3 className="font-medium">{tenant.name}</h3>
                <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                  {tenant.domain && <span>{tenant.domain}</span>}
                  {tenant.kb_count != null && <span>{tenant.kb_count} KBs</span>}
                  {tenant.plan && <span className="capitalize">{tenant.plan}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
      <footer className="border-t bg-background">
        <div className="max-w-6xl mx-auto px-4 py-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">Expertease</p>
            <p className="text-xs text-muted-foreground mt-1">
              Trusted knowledge execution for authors, readers, and evidence-first collaboration.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            <Link to="/" className="text-muted-foreground hover:text-foreground transition-colors">Home</Link>
            <Link to="/login" className="text-muted-foreground hover:text-foreground transition-colors">Sign in</Link>
            <Link to="/signup" className="text-muted-foreground hover:text-foreground transition-colors">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
