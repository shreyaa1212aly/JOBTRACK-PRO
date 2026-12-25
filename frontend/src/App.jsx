import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ToastContainer } from './components/common/ToastContainer.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { LoadingState } from './components/common/EmptyState.jsx';
import { HeroPage } from './pages/HeroPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { VerifyEmailPage } from './pages/VerifyEmailPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { ApplicationsPage } from './pages/ApplicationsPage.jsx';
import { ApplicationDetailPage } from './pages/ApplicationDetailPage.jsx';
import { InterviewsPage } from './pages/InterviewsPage.jsx';
import { ContactsPage } from './pages/ContactsPage.jsx';
import { ContactDetailPage } from './pages/ContactDetailPage.jsx';
import { DocumentsPage } from './pages/DocumentsPage.jsx';
import { NotificationsPage } from './pages/NotificationsPage.jsx';
import { AnalyticsPage } from './pages/AnalyticsPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';
import { AdminPage } from './pages/AdminPage.jsx';
import { CopilotPage } from './pages/CopilotPage.jsx';
import { InterviewTrainerPage } from './pages/InterviewTrainerPage.jsx';
import { ResumeMatcherPage } from './pages/ResumeMatcherPage.jsx';

function ProtectedRoute() {
  const { isAuthenticated, user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="auth-shell">
        <LoadingState label="Restoring session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    if (user && user.email_verified !== true) {
      return (
        <Navigate
          to="/verify-email"
          state={{ email: user.email, source: 'session', from: location }}
          replace
        />
      );
    }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <AppLayout />;
}

function AdminRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingState label="Verifying administrator access..." />;
  }

  if (user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

export function AppRoutes() {
  return (
    <ToastProvider>
      <ToastContainer />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/applications" element={<ApplicationsPage />} />
          <Route path="/applications/:id" element={<ApplicationDetailPage />} />
          <Route path="/interviews" element={<InterviewsPage />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/contacts/:id" element={<ContactDetailPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/copilot" element={<CopilotPage />} />
          <Route path="/resume-matcher" element={<ResumeMatcherPage />} />
          <Route path="/interview-trainer" element={<InterviewTrainerPage />} />
          <Route path="/profile" element={<ProfilePage />} />

          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminPage />} />
          </Route>
        </Route>

        <Route path="/" element={<HeroPage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </ToastProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
