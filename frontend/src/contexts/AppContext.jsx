import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getErrorMessage, tokenStorage } from '../services/api';
import { translations } from '../i18n/translations';

const AppContext = createContext(null);

const DEFAULT_SETTINGS = {
  theme: localStorage.getItem('skillora_theme') === 'dark' ? 'dark' : 'light',
  language: localStorage.getItem('skillora_lang') === 'te' ? 'te' : 'en',
  notifications_enabled: true,
  in_app_notifications: true,
  email_notifications: true,
  font_size: 'medium',
  high_contrast: false,
  reduced_motion: false,
};

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [platformConfig, setPlatformConfig] = useState({
    site_name: 'Skillora',
    tagline: 'Learn. Improve. Achieve.',
    support_email: 'prudhvimareedu89@gmail.com',
    maintenance_mode: false,
    maintenance_message: '',
  });
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const applyDomPreferences = useCallback((s) => {
    const root = document.documentElement;
    const theme = s.theme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-font-size', s.font_size || 'medium');
    root.setAttribute('data-contrast', s.high_contrast ? 'high' : 'normal');
    root.setAttribute('data-reduced-motion', s.reduced_motion ? 'true' : 'false');
    root.setAttribute('lang', s.language || 'en');
    localStorage.setItem('skillora_theme', theme);
    localStorage.setItem('skillora_lang', s.language || 'en');
  }, []);

  useEffect(() => {
    applyDomPreferences(settings);
  }, [settings, applyDomPreferences]);

  const refreshPlatformConfig = useCallback(async () => {
    try {
      const res = await api.get('/api/support/public-config');
      setPlatformConfig(res.data);
    } catch {
      // keep defaults if backend not reachable momentarily
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = tokenStorage.getAccess();
    if (!token) {
      setUser(null);
      setAuthLoading(false);
      return null;
    }
    try {
      const res = await api.get('/api/auth/me');
      setUser(res.data);
      if (res.data?.settings) {
        setSettings((prev) => ({ ...prev, ...res.data.settings }));
      }
      return res.data;
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        tokenStorage.clear();
        setUser(null);
      }
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshPlatformConfig();
    refreshUser();
  }, [refreshPlatformConfig, refreshUser]);

  const setAuthSession = useCallback((data, remember = true) => {
    tokenStorage.setTokens(data.access_token, data.refresh_token, remember);
    setUser(data.user);
    if (data.user?.settings) {
      setSettings((prev) => ({ ...prev, ...data.user.settings }));
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // proceed with client cleanup regardless
    }
    tokenStorage.clear();
    setUser(null);
  }, []);

  const updatePreferences = useCallback(
    async (partial, persistRemote = true) => {
      const next = { ...settings, ...partial };
      setSettings(next);
      if (user && persistRemote) {
        try {
          await api.put('/api/settings', partial);
        } catch (err) {
          showToast(getErrorMessage(err, 'Could not persist preference.'), 'error');
        }
      }
    },
    [settings, user, showToast]
  );

  const t = useCallback(
    (key) => {
      const lang = settings.language === 'te' ? 'te' : 'en';
      return translations[lang]?.[key] || translations.en[key] || key;
    },
    [settings.language]
  );

  const contextValue = useMemo(
    () => ({
      user,
      setUser,
      authLoading,
      settings,
      updatePreferences,
      platformConfig,
      refreshPlatformConfig,
      refreshUser,
      setAuthSession,
      logout,
      showToast,
      t,
    }),
    [
      user,
      authLoading,
      settings,
      updatePreferences,
      platformConfig,
      refreshPlatformConfig,
      refreshUser,
      setAuthSession,
      logout,
      showToast,
      t,
    ]
  );

  return (
    <AppContext.Provider value={contextValue}>
      {children}
      <div className="toast-container" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast ${
              toast.type === 'error'
                ? 'alert-danger'
                : toast.type === 'success'
                ? 'alert-success'
                : toast.type === 'warning'
                ? 'alert-warning'
                : 'alert-info'
            }`}
            style={{ marginBottom: 0 }}
          >
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
