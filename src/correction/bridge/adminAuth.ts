// Local admin helper bridge for src/correction (AdminWorkspace already verifies adminToken).
export type AdminAccessLevel = 0 | 1 | 2 | 3;

const STORAGE_KEY_ADMIN_SESSION = 'flipbook_marking_teacher_session_v1';

export interface StoredAdminSession {
  authed: boolean;
  name: string;
  level: AdminAccessLevel;
}

export function canAccessMarkingWorkspace(level: AdminAccessLevel): boolean {
  return level === 1 || level === 2;
}

export function getStoredAdminSession(): StoredAdminSession {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ADMIN_SESSION);
    if (!raw) return { authed: false, name: '', level: 0 };
    const parsed = JSON.parse(raw) as { name?: string; level?: AdminAccessLevel; accessLevel?: AdminAccessLevel };
    const name = typeof parsed?.name === 'string' ? parsed.name.trim() : '';
    const level = normalizeAdminAccessLevel(parsed?.level ?? parsed?.accessLevel ?? 2);
    if (name && canAccessMarkingWorkspace(level)) {
      return { authed: true, name, level };
    }
  } catch {
    // ignore storage errors
  }
  return { authed: false, name: '', level: 0 };
}

export function saveAdminSession(name: string, level: 1 | 2 = 1): void {
  try {
    localStorage.setItem(
      STORAGE_KEY_ADMIN_SESSION,
      JSON.stringify({ name: name.trim(), level })
    );
    sessionStorage.setItem('faseeh_admin_name', name.trim());
  } catch {
    // ignore storage errors
  }
}

export function clearAdminSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_ADMIN_SESSION);
  } catch {
    // ignore storage errors
  }
}

export function normalizeAdminAccessLevel(
  raw?: number | string | null,
  blocked?: boolean
): AdminAccessLevel {
  if (blocked) return 0;
  const n = Number(raw);
  if (n === 0) return 0;
  if (n === 1) return 1;
  if (n === 3) return 3;
  return 2;
}

export function findMatchingAdminUser(
  users: Array<{ name: string; pin: string; blocked: boolean; accessLevel?: AdminAccessLevel }>,
  name: string,
  pin?: string
) {
  const cleanName = name.trim().toLowerCase();
  const cleanPin = pin !== undefined ? pin.trim() : undefined;
  return (
    users.find((u) => {
      if (u.name.trim().toLowerCase() !== cleanName) return false;
      if (cleanPin !== undefined) return !u.blocked && u.pin.trim() === cleanPin;
      return true;
    }) || null
  );
}
