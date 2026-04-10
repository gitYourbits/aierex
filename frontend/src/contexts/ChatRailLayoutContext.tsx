import { createContext, useContext } from "react";

export type ChatRailLayoutContextValue = {
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
};

export const ChatRailLayoutContext = createContext<ChatRailLayoutContextValue | null>(null);

/** Present for every authenticated route; no-op when not on chat shell paths. */
export function useChatRailLayout() {
  return useContext(ChatRailLayoutContext);
}
