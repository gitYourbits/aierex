import { useState } from "react";
import { authService } from "@/services/authService";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { User, Building, Info } from "lucide-react";

function SettingRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 border-b border-border last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const user = authService.getCurrentUser();
  const [activeTenantId, setActiveTenantId] = useState(authService.getCurrentTenant().tenant_id);

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage your profile and workspace tenant.</p>
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile"><User className="h-3.5 w-3.5 mr-1.5" />Profile</TabsTrigger>
          <TabsTrigger value="tenant"><Building className="h-3.5 w-3.5 mr-1.5" />Tenant</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-4">
          <div className="rounded-xl border bg-card divide-y divide-border overflow-hidden">
            <div className="p-5 flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-gradient-primary flex items-center justify-center">
                <span className="text-2xl font-bold text-white">{user.name[0]}</span>
              </div>
              <div>
                <p className="font-semibold">{user.name}</p>
                <p className="text-sm text-muted-foreground">{user.email}</p>
                <div className="flex items-center gap-2 mt-1">
                  <TrustBadge tier={user.trust_tier} score={user.reputation_score} showScore size="sm" />
                  <span className="text-xs text-muted-foreground capitalize">({user.role})</span>
                </div>
              </div>
            </div>
            <div className="p-5 space-y-4">
              <SettingRow label="Email" description="Used for notifications.">
                <span className="text-sm font-medium">{user.email}</span>
              </SettingRow>
              <SettingRow label="Role" description="Your current access level.">
                <span className="text-sm font-medium capitalize px-3 py-1 bg-muted rounded-lg">{user.role}</span>
              </SettingRow>
              <SettingRow label="Display Name" description="Profile updates are not yet exposed as a backend endpoint.">
                <span className="text-sm font-medium">{user.name}</span>
              </SettingRow>
            </div>
            <div className="p-5 pt-0">
              <Alert>
                <Info className="h-4 w-4" />
                <AlertTitle>Profile editing is planned next</AlertTitle>
                <AlertDescription>
                  Backend currently supports auth/session and tenant switching, but not profile mutation endpoints yet.
                </AlertDescription>
              </Alert>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tenant" className="mt-4">
          <div className="rounded-xl border bg-card p-5 space-y-4">
            {authService.getTenants().map((t) => (
              <div key={t.tenant_id} className={cn("flex items-center gap-4 p-4 rounded-lg border transition-colors cursor-pointer",
                t.tenant_id === activeTenantId ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
              )} onClick={async () => { await authService.switchTenant(t.tenant_id); setActiveTenantId(t.tenant_id); }}>
                <div className="w-10 h-10 rounded-lg bg-gradient-primary flex items-center justify-center">
                  <span className="text-sm font-bold text-white">{t.name[0]}</span>
                </div>
                <div className="flex-1">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{t.domain} · {t.plan}</p>
                </div>
                {t.tenant_id === activeTenantId && (
                  <span className="text-xs font-medium text-primary">Active</span>
                )}
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
