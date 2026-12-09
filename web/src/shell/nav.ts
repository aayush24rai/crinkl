// Where each shell item goes and when it is the active one: the table in
// docs/tasks/2026-12-08-web-app-shell.md. Home and Exports are never active in PR 1
// (Home redirects to /clients, and Exports shares /archive with Receipts).
import { matchPath } from 'react-router-dom';
import type { MessageKey } from '../i18n/en';
import type { IconName } from './icons';

export type NavItem = { label: MessageKey; to: string; icon: IconName; soon?: boolean; activeOn: string[] };

const home: NavItem = { label: 'nav.home', to: '/', icon: 'home', activeOn: [] };
const clients: NavItem = { label: 'nav.clients', to: '/clients', icon: 'clients', activeOn: ['/clients', '/clients/:clientId/capture'] };
const receipts: NavItem = { label: 'nav.receipts', to: '/archive', icon: 'logo', activeOn: ['/archive', '/receipts/:receiptId'] };
const statements: NavItem = { label: 'nav.statements', to: '/statements', icon: 'statements', soon: true, activeOn: ['/statements'] };
const reconcile: NavItem = { label: 'nav.reconcile', to: '/reconcile', icon: 'reconcile', soon: true, activeOn: ['/reconcile'] };
const reports: NavItem = { label: 'nav.reports', to: '/reports', icon: 'reports', soon: true, activeOn: ['/reports'] };
const exports: NavItem = { label: 'nav.exports', to: '/archive', icon: 'exports', activeOn: [] };
const settings: NavItem = { label: 'nav.settings', to: '/settings', icon: 'settings', activeOn: ['/settings', '/account/password'] };
const help: NavItem = { label: 'nav.help', to: '/help', icon: 'help', activeOn: ['/help', '/licenses'] };

export const SIDEBAR_MAIN = [home, clients, receipts, statements, reconcile, reports, exports];
export const SIDEBAR_FOOT = [settings, help];
export const MORE_LIST = [statements, reconcile, reports, exports, settings, help];

const more: NavItem = {
  label: 'nav.more',
  to: '/more',
  icon: 'more',
  // The routes only More lists. Exports is also the Receipts tab, so it isn't here.
  activeOn: ['/more', ...[statements, reconcile, reports, settings, help].flatMap((i) => i.activeOn)],
};
export const TABS_LEFT = [home, clients];
export const TABS_RIGHT = [receipts, more];

export function isActive(item: NavItem, pathname: string): boolean {
  return item.activeOn.some((pattern) => matchPath(pattern, pathname) !== null);
}

export function routeClientId(pathname: string): string | null {
  return matchPath('/clients/:clientId/*', pathname)?.params.clientId ?? null;
}

// "Add receipts" goes to the route's client, else to the client list to pick one.
export function addTarget(pathname: string): string {
  const id = routeClientId(pathname);
  return id ? `/clients/${encodeURIComponent(id)}/capture` : '/clients';
}
