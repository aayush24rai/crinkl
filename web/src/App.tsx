import { Component, lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ArchivePage } from './archive/ArchivePage';
import { RequireState } from './auth/guards';
import { PasswordPage } from './auth/PasswordPage';
import { SetupAuthenticator } from './auth/SetupAuthenticator';
import { SignIn } from './auth/SignIn';
import { Verify } from './auth/Verify';
import { Waiting } from './auth/Waiting';
import { CapturePage } from './capture/CapturePage';
import { ClientsPage } from './clients/ClientsPage';
import { HelpPage } from './help/HelpPage';
import { Home } from './landing/Home';
import { ReceiptPage } from './receipts/ReceiptPage';
import { SettingsPage } from './settings/SettingsPage';
import { AppShell } from './shell/AppShell';
import { MorePage } from './shell/MorePage';
import { ReconcilePage, ReportsPage, StatementsPage } from './soon/pages';
import { ErrorMessage, Page } from './ui';

// Lazy, so the license texts are a separate same-origin chunk, not in the main bundle.
const LicensesPage = lazy(() => import('./licenses/LicensesPage').then((m) => ({ default: m.LicensesPage })));

// A lazy page whose file fails to load (offline, or replaced by a new deploy) shows a
// message instead of blanking the app.
class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Page title="This page didn't load">
        <ErrorMessage message="Check your connection, then reload the page." />
      </Page>
    );
  }
}

// Tenant pages render only for 'ready' sessions: aal2, own password set, firm member.
function Tenant({ children }: { children: ReactNode }) {
  return (
    <RequireState allow={['ready']}>
      <AppShell>{children}</AppShell>
    </RequireState>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/sign-in" element={<RequireState allow={['signed-out']}><SignIn /></RequireState>} />
      <Route
        path="/setup/authenticator"
        element={<RequireState allow={['needs-enroll']}><SetupAuthenticator /></RequireState>}
      />
      <Route path="/verify" element={<RequireState allow={['needs-verify']}><Verify /></RequireState>} />
      <Route
        path="/setup/password"
        element={<RequireState allow={['needs-password']}><PasswordPage required /></RequireState>}
      />
      <Route path="/waiting" element={<RequireState allow={['no-firm']}><Waiting /></RequireState>} />
      <Route path="/clients" element={<Tenant><ClientsPage /></Tenant>} />
      <Route path="/clients/:clientId/capture" element={<Tenant><CapturePage /></Tenant>} />
      <Route path="/receipts/:receiptId" element={<Tenant><ReceiptPage /></Tenant>} />
      <Route path="/archive" element={<Tenant><ArchivePage /></Tenant>} />
      <Route path="/account/password" element={<Tenant><PasswordPage required={false} /></Tenant>} />
      <Route path="/statements" element={<Tenant><StatementsPage /></Tenant>} />
      <Route path="/reconcile" element={<Tenant><ReconcilePage /></Tenant>} />
      <Route path="/reports" element={<Tenant><ReportsPage /></Tenant>} />
      <Route path="/settings" element={<Tenant><SettingsPage /></Tenant>} />
      <Route path="/more" element={<Tenant><MorePage /></Tenant>} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/licenses" element={<LoadBoundary><Suspense fallback={<Page title="Loading…" />}><LicensesPage /></Suspense></LoadBoundary>} />
      <Route path="*" element={<Navigate to="/clients" replace />} />
    </Routes>
  );
}
