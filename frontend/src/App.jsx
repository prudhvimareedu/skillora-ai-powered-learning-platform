import React, { Suspense, lazy, useEffect } from 'react';
import { Navigate, BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider } from './contexts/AppContext';
import { ProtectedAdminRoute, ProtectedUserRoute } from './components/ProtectedRoute';
import { UserLayout } from './layouts/UserLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { LandingPage } from './pages/LandingPage';
import { initAnalytics, trackPageView } from './services/analytics';
import { useCursorInteractions } from './hooks/useCursorInteractions';

// Route-level code splitting keeps initial landing load fast and caches tool/admin/chart chunks independently
const LegalPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const LoginPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.ResetPasswordPage })));
const GoogleCallbackPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.GoogleCallbackPage })));
const VerifyEmailChangePage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.VerifyEmailChangePage })));

const DashboardOverview = lazy(() => import('./pages/dashboard/DashboardOverview').then((m) => ({ default: m.DashboardOverview })));
const SubscriptionPlansPage = lazy(() => import('./pages/dashboard/SubscriptionsAndPayments').then((m) => ({ default: m.SubscriptionPlansPage })));
const PaymentHistoryPage = lazy(() => import('./pages/dashboard/SubscriptionsAndPayments').then((m) => ({ default: m.PaymentHistoryPage })));
const SettingsPage = lazy(() => import('./pages/dashboard/SettingsHelpAccount').then((m) => ({ default: m.SettingsPage })));
const HelpPage = lazy(() => import('./pages/dashboard/SettingsHelpAccount').then((m) => ({ default: m.HelpPage })));
const AccountPage = lazy(() => import('./pages/dashboard/SettingsHelpAccount').then((m) => ({ default: m.AccountPage })));

const AIToolsHub = lazy(() => import('./pages/tools/AIToolsHub').then((m) => ({ default: m.AIToolsHub })));
const ChatAssistantPage = lazy(() => import('./pages/tools/ChatAssistantPage').then((m) => ({ default: m.ChatAssistantPage })));
const ResumeAnalyzerPage = lazy(() => import('./pages/tools/ResumeAnalyzerPage').then((m) => ({ default: m.ResumeAnalyzerPage })));
const TextSummarizerPage = lazy(() => import('./pages/tools/TextSummarizerPage').then((m) => ({ default: m.TextSummarizerPage })));
const InterviewPrepPage = lazy(() => import('./pages/tools/InterviewPrepPage').then((m) => ({ default: m.InterviewPrepPage })));

const AdminOverview = lazy(() => import('./pages/admin/AdminOverview').then((m) => ({ default: m.AdminOverview })));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsers').then((m) => ({ default: m.AdminUsersPage })));
const AdminUserDetailPage = lazy(() => import('./pages/admin/AdminUsers').then((m) => ({ default: m.AdminUserDetailPage })));
const AdminSubscriptionsPage = lazy(() => import('./pages/admin/AdminSubscriptionsTransactions').then((m) => ({ default: m.AdminSubscriptionsPage })));
const AdminTransactionsPage = lazy(() => import('./pages/admin/AdminSubscriptionsTransactions').then((m) => ({ default: m.AdminTransactionsPage })));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsSettings').then((m) => ({ default: m.AdminAnalyticsPage })));
const AdminSettingsPage = lazy(() => import('./pages/admin/AdminAnalyticsSettings').then((m) => ({ default: m.AdminSettingsPage })));
const AdminEnquiriesPage = lazy(() => import('./pages/admin/AdminEnquiries').then((m) => ({ default: m.AdminEnquiriesPage })));

function RouteFallback() {
  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }} aria-busy="true">
      <div className="skeleton skeleton-title" />
      <div className="grid-3">
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
      <div className="skeleton skeleton-panel" />
    </div>
  );
}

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
        <Suspense fallback={<RouteFallback />}>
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
        </Suspense>
      </BrowserRouter>
    </AppProvider>
  );
}
