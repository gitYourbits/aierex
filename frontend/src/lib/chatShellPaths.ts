/** Chat list + chat room use alternate shell (history rail, no main nav sidebar). Studio stays on normal shell. */
export function isChatShellPath(pathname: string): boolean {
  if (pathname === "/chats") return true;
  if (pathname === "/chats/studio" || pathname.startsWith("/chats/studio/")) return false;
  return /^\/chats\/[^/]+$/.test(pathname);
}
