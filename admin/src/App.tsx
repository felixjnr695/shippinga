import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { LoginPage } from './pages/Login';
import { ChangePasswordPage } from './pages/ChangePassword';
import { DashboardPage } from './pages/Dashboard';
import { ShipmentsPage } from './pages/Shipments';
import { ShipmentNewPage } from './pages/ShipmentNew';
import { ShipmentDetailPage } from './pages/ShipmentDetail';
import { TrackingHistoryPage } from './pages/TrackingHistory';
import { InvoicesPage } from './pages/Invoices';
import { InvoiceNewPage } from './pages/InvoiceNew';
import { InvoiceDetailPage } from './pages/InvoiceDetail';
import { PaymentsPage } from './pages/Payments';
import { ReceiptsPage } from './pages/Receipts';
import { ReceiptDetailPage } from './pages/ReceiptDetail';
import { OutstandingPage } from './pages/Outstanding';
import { QuotesPage } from './pages/Quotes';
import { QuoteDetailPage } from './pages/QuoteDetail';
import { EnquiriesPage } from './pages/Enquiries';
import { EnquiryDetailPage } from './pages/EnquiryDetail';
import { CustomersPage } from './pages/Customers';
import { CustomerDetailPage } from './pages/CustomerDetail';
import { UsersPage } from './pages/Users';
import { EmailHistoryPage } from './pages/EmailHistory';
import { ActivityLogsPage } from './pages/ActivityLogs';
import { SettingsPage } from './pages/Settings';
import { NotFoundPage } from './pages/NotFound';

function FullPageSpinner() {
  return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Spinner label="Loading console…" /></div>;
}

function Protected({ children, superOnly = false }: { children: ReactNode; superOnly?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (user.mustChangePassword && location.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  if (superOnly && user.role !== 'super_admin') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export function App() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageSpinner />;
  if (!user && location.pathname === '/change-password') return <Navigate to="/login" replace />;

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/change-password" element={<Protected><ChangePasswordPage /></Protected>} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/shipments" element={<ShipmentsPage />} />
        <Route path="/shipments/new" element={<ShipmentNewPage />} />
        <Route path="/shipments/:id" element={<ShipmentDetailPage />} />
        <Route path="/tracking" element={<TrackingHistoryPage />} />
        <Route path="/invoices" element={<InvoicesPage />} />
        <Route path="/invoices/new" element={<InvoiceNewPage />} />
        <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/receipts" element={<ReceiptsPage />} />
        <Route path="/receipts/:id" element={<ReceiptDetailPage />} />
        <Route path="/outstanding" element={<OutstandingPage />} />
        <Route path="/quotes" element={<QuotesPage />} />
        <Route path="/quotes/:id" element={<QuoteDetailPage />} />
        <Route path="/enquiries" element={<EnquiriesPage />} />
        <Route path="/enquiries/:id" element={<EnquiryDetailPage />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/customers/:id" element={<CustomerDetailPage />} />
        <Route path="/users" element={<Protected superOnly><UsersPage /></Protected>} />
        <Route path="/emails" element={<EmailHistoryPage />} />
        <Route path="/activity" element={<Protected superOnly><ActivityLogsPage /></Protected>} />
        <Route path="/settings" element={<Protected superOnly><SettingsPage /></Protected>} />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
    </Routes>
  );
}
