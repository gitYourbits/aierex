import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { TopBar } from "@/components/shell/TopBar";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/lib/theme";

const authServiceMock = vi.hoisted(() => ({
  subscribe: vi.fn(),
  getCurrentUser: vi.fn(),
  getCurrentTenant: vi.fn(),
  getTenants: vi.fn(),
  getActiveRole: vi.fn(),
  isAuthenticated: vi.fn(),
  isBootstrapped: vi.fn(),
  logout: vi.fn(),
  switchTenant: vi.fn(),
}));

const apiClientMock = vi.hoisted(() => ({
  post: vi.fn(),
}));

vi.mock("@/services/authService", () => ({
  authService: authServiceMock,
}));

vi.mock("@/services/apiClient", () => ({
  apiClient: apiClientMock,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}{location.search}</div>;
}

describe("author top bar routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authServiceMock.subscribe.mockReturnValue(() => {});
    authServiceMock.getActiveRole.mockReturnValue("author");
    authServiceMock.isAuthenticated.mockReturnValue(true);
    authServiceMock.isBootstrapped.mockReturnValue(true);
    authServiceMock.getCurrentUser.mockReturnValue({
      user_id: "u-002",
      name: "Marcus Chen",
      email: "marcus@expertease.ai",
      role: "author",
      tenant_id: "t-001",
      reputation_score: 82,
      trust_tier: "trusted",
    });
    authServiceMock.getCurrentTenant.mockReturnValue({
      tenant_id: "t-001",
      name: "Expertease Labs",
      plan: "enterprise",
    });
    authServiceMock.getTenants.mockReturnValue([
      { tenant_id: "t-001", name: "Expertease Labs", plan: "enterprise" },
    ]);
  });

  it("routes author search intent to owned-work discovery", async () => {
    apiClientMock.post.mockResolvedValue({ intent: "search", confidence: 0.9, reason: "search" });

    render(
      <MemoryRouter initialEntries={["/author/dashboard"]}>
        <ThemeProvider>
          <AuthProvider>
            <Routes>
              <Route
                path="*"
                element={
                  <>
                    <TopBar />
                    <LocationProbe />
                  </>
                }
              />
            </Routes>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Global search"), { target: { value: "risk model" } });
    fireEvent.submit(screen.getByLabelText("Global search").closest("form")!);

    await waitFor(() =>
      expect(screen.getByTestId("location-probe").textContent).toBe("/author/knowledgebases?q=risk%20model"),
    );
  });

  it("routes author questions to the dedicated author assistant", async () => {
    apiClientMock.post.mockResolvedValue({ intent: "question", confidence: 0.9, reason: "question" });

    render(
      <MemoryRouter initialEntries={["/author/dashboard"]}>
        <ThemeProvider>
          <AuthProvider>
            <Routes>
              <Route
                path="*"
                element={
                  <>
                    <TopBar />
                    <LocationProbe />
                  </>
                }
              />
            </Routes>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Global search"), { target: { value: "What needs attention today?" } });
    fireEvent.submit(screen.getByLabelText("Global search").closest("form")!);

    await waitFor(() =>
      expect(screen.getByTestId("location-probe").textContent).toBe("/author/assistant?q=What%20needs%20attention%20today%3F"),
    );
  });
});
