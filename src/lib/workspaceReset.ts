export const DAAS_RESET_EPOCH_KEY = 'DAAS_WORKSPACE_EPOCH';
export const DAAS_RESET_EPOCH_VALUE = 'daas-media-hq-2026-12-04-v1';

/**
 * Ensures any pre-rebrand UVL local browser state is wiped once when upgrading
 * to DaaS.media HQ (preserving new DaaS.media HQ data across future refreshes).
 */
export function ensureCleanDaasWorkspaceEpoch(): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }

  try {
    const currentEpoch = window.localStorage.getItem(DAAS_RESET_EPOCH_KEY);
    if (currentEpoch === DAAS_RESET_EPOCH_VALUE) {
      return;
    }

    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('UVL_') || k.startsWith('uvl_') || k.startsWith('DAAS_'))) {
        keysToRemove.push(k);
      }
    }

    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }

    window.localStorage.setItem(DAAS_RESET_EPOCH_KEY, DAAS_RESET_EPOCH_VALUE);
  } catch {
    // Ignore storage quota / privacy mode errors cleanly
  }
}
