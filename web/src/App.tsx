import type { ReactNode } from 'react';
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
import { ReceiptPage } from './receipts/ReceiptPage';
import { AppShell } from './ui';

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
      <Route path="/help" element={<HelpPage />} />
      <Route path="*" element={<Navigate to="/clients" replace />} />
    </Routes>
  );
}
