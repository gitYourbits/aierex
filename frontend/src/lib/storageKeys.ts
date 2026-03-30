/** Browser storage keys — rebranded from expertease_*; legacy keys migrated once on read. */

export const AUTH_TOKEN_KEY = "xpert_auth_token";
export const TENANT_KEY = "xpert_tenant_id";

const LEGACY_AUTH_TOKEN_KEY = "expertease_auth_token";
const LEGACY_TENANT_KEY = "expertease_tenant_id";

export function migrateLegacyLocalStorage(): void {
  try {
    if (!localStorage.getItem(AUTH_TOKEN_KEY) && localStorage.getItem(LEGACY_AUTH_TOKEN_KEY)) {
      localStorage.setItem(AUTH_TOKEN_KEY, localStorage.getItem(LEGACY_AUTH_TOKEN_KEY)!);
      localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
    }
    if (!localStorage.getItem(TENANT_KEY) && localStorage.getItem(LEGACY_TENANT_KEY)) {
      localStorage.setItem(TENANT_KEY, localStorage.getItem(LEGACY_TENANT_KEY)!);
      localStorage.removeItem(LEGACY_TENANT_KEY);
    }
  } catch {
    // ignore private mode / quota
  }
}
