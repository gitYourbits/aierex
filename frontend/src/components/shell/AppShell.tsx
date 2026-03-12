import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

export function AppShell() {
  return (
    <SidebarProvider defaultOpen>
      <div className="min-h-screen flex w-full bg-background">
        <Sidebar />
        <SidebarInset className="min-w-0 bg-transparent">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-80"
            style={{
              background:
                "radial-gradient(circle at 12% -10%, hsl(var(--primary) / 0.08), transparent 30%), radial-gradient(circle at 88% -12%, hsl(271 75% 60% / 0.08), transparent 28%)",
            }}
          />
          <div className="relative z-10 flex min-h-screen flex-col">
            <TopBar />
            <main className="flex-1 min-w-0" id="main-content" aria-label="Main content">
              <div className="flex items-center gap-2 px-4 py-2 border-b subtle-divider lg:hidden">
                <SidebarTrigger />
              </div>
              <div className="animate-fade-in">
                <Outlet />
              </div>
            </main>
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
