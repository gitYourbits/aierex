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

vi.mock("@/services/authService", () => ({
  authService: authServiceMock,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}{location.search}</div>;
}

const SEARCH_LABEL = "Platform assistant query";

describe("top bar platform assistant entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authServiceMock.subscribe.mockReturnValue(() => {});
    authServiceMock.getActiveRole.mockReturnValue("author");
    authServiceMock.isAuthenticated.mockReturnValue(true);
    authServiceMock.isBootstrapped.mockReturnValue(true);
    authServiceMock.getCurrentUser.mockReturnValue({
      user_id: "u-002",
      name: "Marcus Chen",
      email: "marcus@xpertt.in",
      role: "author",
      tenant_id: "t-001",
      reputation_score: 82,
      trust_tier: "trusted",
    });
    authServiceMock.getCurrentTenant.mockReturnValue({
      tenant_id: "t-001",
      name: "aierex Labs",
      plan: "enterprise",
    });
    authServiceMock.getTenants.mockReturnValue([
      { tenant_id: "t-001", name: "aierex Labs", plan: "enterprise" },
    ]);
  });

  it("navigates search text to the platform assistant with query string", async () => {
    render(
      <MemoryRouter initialEntries={["/home"]}>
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

    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: "risk model" } });
    fireEvent.submit(screen.getByLabelText(SEARCH_LABEL).closest("form")!);

    await waitFor(() =>
      expect(screen.getByTestId("location-probe").textContent).toBe("/assistant?q=risk%20model"),
    );
  });

  it("navigates questions to the same platform assistant route", async () => {
    render(
      <MemoryRouter initialEntries={["/home"]}>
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

    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), {
      target: { value: "What needs attention today?" },
    });
    fireEvent.submit(screen.getByLabelText(SEARCH_LABEL).closest("form")!);

    await waitFor(() =>
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/assistant?q=What%20needs%20attention%20today%3F",
      ),
    );
  });
});
