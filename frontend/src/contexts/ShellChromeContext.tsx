import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

const HOME_RIGHT_RAIL_KEY = "expertease.shell.homeRightSidebarOpen";

type ShellChromeContextValue = {
  /** When true, Home shows the right “Ask AI / follows” rail (lg+). Persisted. */
  homeRightSidebarOpen: boolean;
  setHomeRightSidebarOpen: (open: boolean) => void;
  toggleHomeRightSidebar: () => void;
  /** `/home` default feed (not `?sort=history`) — right rail applies here only. */
  isHomeRightRailApplicable: boolean;
};

const ShellChromeContext = createContext<ShellChromeContextValue | null>(null);

export function ShellChromeProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isHomeRightRailApplicable =
    location.pathname === "/home" && searchParams.get("sort") !== "history";

  const [homeRightSidebarOpen, setHomeRightSidebarOpenState] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      const v = localStorage.getItem(HOME_RIGHT_RAIL_KEY);
      if (v === "0") return false;
      if (v === "1") return true;
    } catch {
      /* ignore */
    }
    return true;
  });

  const setHomeRightSidebarOpen = useCallback((open: boolean) => {
    setHomeRightSidebarOpenState(open);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HOME_RIGHT_RAIL_KEY, homeRightSidebarOpen ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [homeRightSidebarOpen]);

  const toggleHomeRightSidebar = useCallback(() => {
    setHomeRightSidebarOpenState((o) => !o);
  }, []);

  const value = useMemo(
    () => ({
      homeRightSidebarOpen,
      setHomeRightSidebarOpen,
      toggleHomeRightSidebar,
      isHomeRightRailApplicable,
    }),
    [homeRightSidebarOpen, setHomeRightSidebarOpen, toggleHomeRightSidebar, isHomeRightRailApplicable],
  );

  return <ShellChromeContext.Provider value={value}>{children}</ShellChromeContext.Provider>;
}

export function useShellChrome() {
  const ctx = useContext(ShellChromeContext);
  if (!ctx) {
    throw new Error("useShellChrome must be used within ShellChromeProvider");
  }
  return ctx;
}
