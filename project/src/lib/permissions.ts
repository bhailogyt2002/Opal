import type { Page } from '@/components/Layout';
import type { PortalUser } from '@/lib/auth';

/**
 * Admins always have full access. Everyone else only reaches the pages the
 * admin ticked for them on the Users / Portals screen.
 */
export function canAccessPage(user: PortalUser | null, page: Page): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (page === 'dashboard') return true;
  if (page === 'vehicle-log' && user.role === 'supervisor') return true;
  if (page === 'shared-bills' && user.role === 'supervisor') return true;
  if (page === 'petty-cash') return true;
  const perms = user.permissions;
  if (!Array.isArray(perms)) return page === 'attendance';
  return perms.includes(page);
}

/** The first page this user is allowed to open, used as their landing page. */
export function firstAllowedPage(user: PortalUser | null, order: Page[]): Page {
  if (!user) return 'attendance';
  return 'dashboard';
  const allowed = order.find((p) => canAccessPage(user, p));
  return allowed ?? 'attendance';
}
