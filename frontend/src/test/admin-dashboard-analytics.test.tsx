import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdminDashboardPage from "@/pages/AdminDashboardPage";

const authMock = vi.hoisted(() => ({
  hasRole: vi.fn(),
  logout: vi.fn(),
}));

const useAuthMock = vi.hoisted(() => ({
  user: { name: "Admin", email: "admin@example.com" },
}));

const pubAppsMock = vi.hoisted(() => ({
  adminList: vi.fn(),
}));

const analyticsMock = vi.hoisted(() => ({
  overview: vi.fn(),
  traffic: vi.fn(),
  users: vi.fn(),
  content: vi.fn(),
  assistant: vi.fn(),
  revenue: vi.fn(),
  funnels: vi.fn(),
}));

const trustMock = vi.hoisted(() => ({
  getDisputes: vi.fn(),
  getDriftAlerts: vi.fn(),
  getAuditLog: vi.fn(),
  acknowledgeAlert: vi.fn(),
}));

vi.mock("@/services/authService", () => ({ authService: authMock }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => useAuthMock }));
vi.mock("@/services/publisherApplicationService", () => ({ publisherApplicationService: pubAppsMock }));
vi.mock("@/services/adminAnalyticsService", () => ({ adminAnalyticsService: analyticsMock }));
vi.mock("@/services/trustService", () => ({ trustService: trustMock }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

describe("Admin dashboard analytics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.hasRole.mockReturnValue(true);
    pubAppsMock.adminList.mockResolvedValue([]);
    analyticsMock.overview.mockResolvedValue({ overview: { total_users: 20, traffic_events: 50 } });
    analyticsMock.traffic.mockResolvedValue({ traffic: { series: [] } });
    analyticsMock.users.mockResolvedValue({ users: { series: [] } });
    analyticsMock.content.mockResolvedValue({ content: { desk_series: [] } });
    analyticsMock.assistant.mockResolvedValue({ assistant: { series: [] } });
    analyticsMock.revenue.mockResolvedValue({ revenue: { top_publishers: [] } });
    analyticsMock.funnels.mockResolvedValue({ funnels: { signup_to_application_pct: 10, application_to_approval_pct: 30 } });
    trustMock.getDisputes.mockResolvedValue([]);
    trustMock.getDriftAlerts.mockResolvedValue([]);
    trustMock.getAuditLog.mockResolvedValue([]);
  });

  it("renders analytics and operations tabs", async () => {
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Team dashboard")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Platform analytics" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Platform operations" })).toBeInTheDocument();

    await waitFor(() => expect(analyticsMock.overview).toHaveBeenCalled());
  });
});

