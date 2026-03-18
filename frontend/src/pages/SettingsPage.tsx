import { useState } from "react";
import { authService } from "@/services/authService";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { User, Building, Info } from "lucide-react";

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 border-b border-border last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description && (
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const user = authService.getCurrentUser();
  const [activeTenantId, setActiveTenantId] = useState(
    authService.getCurrentTenant().tenant_id
  );

  return (
    <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Profile and workspace preferences.
        </p>
      </div>

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList className="w-full grid grid-cols-2 h-11 bg-muted/50 p-1">
          <TabsTrigger value="profile" className="gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
            <User className="h-3.5 w-3.5" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="tenant" className="gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
            <Building className="h-3.5 w-3.5" />
            Workspace
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-0 space-y-4">
          <div className="rounded-xl border bg-card overflow-hidden shadow-sm">
            <div className="p-5 flex items-center gap-4">
              <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-xl font-bold text-primary">
                  {(user.name ?? "U")[0].toUpperCase()}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground truncate">{user.name}</p>
                <p className="text-sm text-muted-foreground truncate">{user.email}</p>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <TrustBadge
                    tier={user.trust_tier}
                    score={user.reputation_score}
                    showScore
                    size="sm"
                  />
                  <span className="text-xs text-muted-foreground capitalize">
                    {user.role}
                  </span>
                </div>
              </div>
            </div>
            <div className="px-5 pb-5 space-y-0">
              <SettingRow label="Email" description="Used for sign-in and notifications.">
                <span className="text-sm text-foreground">{user.email}</span>
              </SettingRow>
              <SettingRow label="Role" description="Your access level in the current workspace.">
                <span
                  className={cn(
                    "text-sm font-medium capitalize px-3 py-1 rounded-lg",
                    "bg-muted text-muted-foreground"
                  )}
                >
                  {user.role}
                </span>
              </SettingRow>
              <SettingRow label="Display name" description="Shown across the app.">
                <span className="text-sm text-foreground">{user.name}</span>
              </SettingRow>
            </div>
            <div className="px-5 pb-5">
              <Alert className="border-muted bg-muted/30">
                <Info className="h-4 w-4 text-muted-foreground" />
                <AlertTitle className="text-foreground">Profile editing</AlertTitle>
                <AlertDescription>
                  Profile and password updates are planned; the backend does not yet expose mutation endpoints.
                </AlertDescription>
              </Alert>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tenant" className="mt-0">
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <p className="text-sm text-muted-foreground">
              Switch your active workspace (author channel). Your current tenant determines which knowledge bases you manage.
            </p>
            <div className="space-y-2">
              {authService.getTenants().map((t) => (
                <button
                  key={t.tenant_id}
                  type="button"
                  onClick={async () => {
                    await authService.switchTenant(t.tenant_id);
                    setActiveTenantId(t.tenant_id);
                  }}
                  className={cn(
                    "w-full flex items-center gap-4 p-4 rounded-xl border text-left transition-colors",
                    t.tenant_id === activeTenantId
                      ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                      : "border-border bg-background hover:bg-muted/50"
                  )}
                >
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-sm font-bold text-primary">
                      {(t.name ?? "T")[0].toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{t.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {t.domain} · {t.plan}
                    </p>
                  </div>
                  {t.tenant_id === activeTenantId && (
                    <span className="text-xs font-medium text-primary shrink-0">
                      Active
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
