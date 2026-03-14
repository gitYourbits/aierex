import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

export function AppShell() {
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <Sidebar />
        <SidebarInset className="min-w-0">
          <div className="flex min-h-screen flex-col">
            <TopBar />
            <main className="flex-1 min-w-0" id="main-content" aria-label="Main content">
              <div className="flex items-center gap-2 border-b px-4 py-2 lg:hidden">
                <SidebarTrigger />
              </div>
              <Outlet />
            </main>
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
