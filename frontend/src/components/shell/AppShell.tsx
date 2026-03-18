import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { RightSidebar } from "./RightSidebar";
import { AuthenticatedFooter } from "./AuthenticatedFooter";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

export function AppShell() {
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <Sidebar />
        <SidebarInset className="min-w-0 flex flex-col flex-1">
          <TopBar />
          <div className="flex flex-1 min-h-0">
            <main className="flex-1 min-w-0 min-h-0 flex flex-col" id="main-content" aria-label="Main content">
              <div className="flex items-center gap-2 border-b px-4 py-2 lg:hidden">
                <SidebarTrigger />
              </div>
              <div className="flex-1 min-h-0 overflow-auto">
                <Outlet />
              </div>
            </main>
            <RightSidebar />
          </div>
          <AuthenticatedFooter />
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
