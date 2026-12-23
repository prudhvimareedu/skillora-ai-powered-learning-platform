// Prefetch lazy route chunks on hover/focus so sidebar transitions feel instant
const LOADERS = {
  '/dashboard': () => import('../pages/dashboard/DashboardOverview'),
  '/dashboard/tools': () => import('../pages/tools/AIToolsHub'),
  '/dashboard/tools/chat': () => import('../pages/tools/ChatAssistantPage'),
  '/dashboard/tools/resume': () => import('../pages/tools/ResumeAnalyzerPage'),
  '/dashboard/tools/summarizer': () => import('../pages/tools/TextSummarizerPage'),
  '/dashboard/tools/interview': () => import('../pages/tools/InterviewPrepPage'),
  '/dashboard/plans': () => import('../pages/dashboard/SubscriptionsAndPayments'),
  '/dashboard/payments': () => import('../pages/dashboard/SubscriptionsAndPayments'),
  '/dashboard/settings': () => import('../pages/dashboard/SettingsHelpAccount'),
  '/dashboard/help': () => import('../pages/dashboard/SettingsHelpAccount'),
  '/dashboard/account': () => import('../pages/dashboard/SettingsHelpAccount'),
  '/admin': () => import('../pages/admin/AdminOverview'),
  '/admin/users': () => import('../pages/admin/AdminUsers'),
  '/admin/subscriptions': () => import('../pages/admin/AdminSubscriptionsTransactions'),
  '/admin/transactions': () => import('../pages/admin/AdminSubscriptionsTransactions'),
  '/admin/analytics': () => import('../pages/admin/AdminAnalyticsSettings'),
  '/admin/enquiries': () => import('../pages/admin/AdminEnquiries'),
  '/admin/settings': () => import('../pages/admin/AdminAnalyticsSettings'),
};

const prefetched = new Set();

export function prefetchRoute(path) {
  if (!path || prefetched.has(path)) return;
  const loader = LOADERS[path];
  if (!loader) return;
  prefetched.add(path);
  loader().catch(() => {
    prefetched.delete(path);
  });
}
