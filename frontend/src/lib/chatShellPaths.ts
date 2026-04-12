/** Chat list + chat room use alternate shell (history rail, no main nav sidebar). Studio stays on normal shell. */
export function isChatShellPath(pathname: string): boolean {
  if (pathname === "/chats") return true;
  if (pathname === "/chats/studio" || pathname.startsWith("/chats/studio/")) return false;
  return /^\/chats\/[^/]+$/.test(pathname);
}

/** Active conversation (`/chats/:chat_id`) — layout uses an internal message scroller and hides the global shell footer. */
export function isChatRoomDetailPath(pathname: string): boolean {
  const m = pathname.match(/^\/chats\/([^/]+)$/);
  return Boolean(m && m[1] !== "studio");
}
