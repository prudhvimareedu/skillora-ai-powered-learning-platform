import React, { useEffect } from 'react';
import { Navigate, BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider } from './contexts/AppContext';
import { ProtectedAdminRoute, ProtectedUserRoute } from './components/ProtectedRoute';
import { UserLayout } from './layouts/UserLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { LandingPage } from './pages/LandingPage';
import { LegalPage } from './pages/LegalPage';
import {
  ForgotPasswordPage,
  GoogleCallbackPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailChangePage,
} from './pages/auth/AuthPages';
import { DashboardOverview } from './pages/dashboard/DashboardOverview';
import { PaymentHistoryPage, SubscriptionPlansPage } from './pages/dashboard/SubscriptionsAndPayments';
import { AccountPage, HelpPage, SettingsPage } from './pages/dashboard/SettingsHelpAccount';
import { AIToolsHub } from './pages/tools/AIToolsHub';
import { ChatAssistantPage } from './pages/tools/ChatAssistantPage';
import { ResumeAnalyzerPage } from './pages/tools/ResumeAnalyzerPage';
import { TextSummarizerPage } from './pages/tools/TextSummarizerPage';
import { InterviewPrepPage } from './pages/tools/InterviewPrepPage';
import { AdminOverview } from './pages/admin/AdminOverview';
import { AdminUserDetailPage, AdminUsersPage } from './pages/admin/AdminUsers';
import { AdminSubscriptionsPage, AdminTransactionsPage } from './pages/admin/AdminSubscriptionsTransactions';
import { AdminAnalyticsPage, AdminSettingsPage } from './pages/admin/AdminAnalyticsSettings';
import { AdminEnquiriesPage } from './pages/admin/AdminEnquiries';
import { initAnalytics, trackPageView } from './services/analytics';
import { useCursorInteractions } from './hooks/useCursorInteractions';

function AnalyticsTracker() {
  const location = useLocation();
  useEffect(() => {
    initAnalytics();
  }, []);
  useEffect(() => {
    trackPageView(location.pathname + location.search);
  }, [location]);
  return null;
}

function NotFoundPage() {
  return (
    <div className="loading-screen" style={{ textAlign: 'center', padding: 24 }}>
      <h1 className="gradient-text" style={{ fontSize: '4rem', fontWeight: 800 }}>404</h1>
      <h2>Page Not Found</h2>
      <p className="muted">The page you are looking for does not exist or has been moved.</p>
      <Link to="/" className="btn btn-primary">Go Back Home</Link>
    </div>
  );
}

export default function App() {
  useCursorInteractions();
  return (
    <AppProvider>
      <BrowserRouter>
        <AnalyticsTracker />
        <Routes>
          {/* Public */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
          <Route path="/verify-email" element={<VerifyEmailChangePage />} />
          <Route path="/admin/login" element={<Navigate to="/login?role=admin" replace />} />
          <Route path="/help-centre" element={<LegalPage type="help" />} />
          <Route path="/privacy" element={<LegalPage type="privacy" />} />
          <Route path="/terms" element={<LegalPage type="terms" />} />

          {/* User Dashboard */}
          <Route
            path="/dashboard"
            element={
              <ProtectedUserRoute>
                <UserLayout />
              </ProtectedUserRoute>
            }
          >
            <Route index element={<DashboardOverview />} />
            <Route path="tools" element={<AIToolsHub />} />
            <Route path="tools/chat" element={<ChatAssistantPage />} />
            <Route path="tools/resume" element={<ResumeAnalyzerPage />} />
            <Route path="tools/summarizer" element={<TextSummarizerPage />} />
            <Route path="tools/interview" element={<InterviewPrepPage />} />
            <Route path="plans" element={<SubscriptionPlansPage />} />
            <Route path="payments" element={<PaymentHistoryPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="help" element={<HelpPage />} />
            <Route path="account" element={<AccountPage />} />
          </Route>

          {/* Administrator Dashboard */}
          <Route
            path="/admin"
            element={
              <ProtectedAdminRoute>
                <AdminLayout />
              </ProtectedAdminRoute>
            }
          >
            <Route index element={<AdminOverview />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="users/:userId" element={<AdminUserDetailPage />} />
            <Route path="subscriptions" element={<AdminSubscriptionsPage />} />
            <Route path="transactions" element={<AdminTransactionsPage />} />
            <Route path="analytics" element={<AdminAnalyticsPage />} />
            <Route path="enquiries" element={<AdminEnquiriesPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
