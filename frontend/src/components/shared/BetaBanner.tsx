/**
 * Global beta notice — shown under primary headers on public and authenticated shells.
 */
export function BetaBanner() {
  return (
    <div
      role="status"
      className="border-b border-amber-500/25 bg-amber-500/[0.07] dark:bg-amber-400/[0.09] px-3 py-2 text-center text-[11px] sm:text-xs leading-snug text-amber-950/90 dark:text-amber-50/90"
    >
      <span className="font-medium">Beta.</span>{" "}
      <span className="text-amber-900/85 dark:text-amber-100/85">
        Some UI areas are placeholders or simplified; core journeys (sign-in, knowledge bases, uploads, chats, queries,
        and community flows) run against the live backend end-to-end.
      </span>
    </div>
  );
}
