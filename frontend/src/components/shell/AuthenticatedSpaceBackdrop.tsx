/**
 * Decorative depth field for the authenticated shell (pointer-events none).
 */
export function AuthenticatedSpaceBackdrop() {
  return (
    <div className="authenticated-space-backdrop" aria-hidden>
      <div className="authenticated-space-depth-light dark:hidden" />
      <div className="authenticated-space-depth-dark hidden dark:block" />
    </div>
  );
}
