import React, { useState } from 'react';
import {
  Bell,
  Eye,
  Globe,
  LogOut,
  Menu,
  Type,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { LANG_LABELS, t, type LangCode } from '../lib/i18n.ts';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface AppShellProps {
  roleLabel: string;
  navItems: NavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function AppShell({
  roleLabel,
  navItems,
  activeTab,
  onTabChange,
  title,
  subtitle,
  children,
}: AppShellProps) {
  const {
    user,
    unreadCount,
    language,
    setLanguage,
    largeText,
    setLargeText,
    highContrast,
    setHighContrast,
    logout,
    apiFetch,
    refreshMe,
  } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<Array<{ id: number; title: string; message: string; isRead: boolean; createdAt: string }>>([]);

  const strings = t(language);

  const openNotifications = async () => {
    setNotifOpen((prev) => !prev);
    if (!notifOpen) {
      try {
        const res = await apiFetch('/api/notifications');
        if (res.ok) {
          const data = await res.json();
          setNotifs(data.notifications || []);
        }
      } catch (err) {
        console.error(err);
      }
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await refreshMe();
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#123D35] text-white">
      <div className="px-6 py-6 border-b border-white/10">
        <button
          type="button"
          onClick={() => onTabChange(navItems[0]?.id || 'home')}
          className="text-left"
        >
          <p className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            MediBridge
          </p>
          <p className="text-xs text-[#E5F1E8]/80 mt-0.5">{roleLabel}</p>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label={`${roleLabel} navigation`}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onTabChange(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5E6C8] ${
                active
                  ? 'bg-[#E5F1E8] text-[#123D35]'
                  : 'text-[#E5F1E8]/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="font-mono tabular-nums text-xs px-1.5 py-0.5 rounded bg-[#D49A55] text-[#123D35] font-semibold">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="flex items-center gap-3 px-2">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.fullName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover shrink-0 border border-white/20"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-[#E5F1E8]/20 text-white font-semibold flex items-center justify-center shrink-0 text-sm">
              {user?.fullName?.slice(0, 1).toUpperCase() || 'U'}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user?.fullName}</p>
            <p className="text-xs text-[#E5F1E8]/70 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-white/10 hover:bg-white/15 text-white transition-colors min-h-[40px]"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8F6] text-[#24332D]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 xl:w-68 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen flex-col">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[82vw] h-full z-10 shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-4 z-20 p-2 rounded-lg text-white/80 hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#DCE6DF] px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-[#DCE6DF] text-[#123D35] hover:bg-[#E5F1E8]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-[#123D35] truncate">{title}</h1>
              {subtitle && (
                <p className="text-xs sm:text-sm text-[#24332D]/70 truncate hidden sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Language Toggle */}
            <label className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-[#123D35] border border-[#DCE6DF] rounded-lg px-2.5 py-1.5 bg-[#F6F8F6]">
              <Globe className="w-3.5 h-3.5" />
              <span className="sr-only">Preferred language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LangCode)}
                className="bg-transparent focus:outline-none cursor-pointer"
              >
                {(['en', 'hi', 'gu'] as LangCode[]).map((code) => (
                  <option key={code} value={code}>
                    {LANG_LABELS[code]}
                  </option>
                ))}
              </select>
            </label>

            {/* Accessibility quick toggles */}
            <button
              type="button"
              onClick={() => setLargeText(!largeText)}
              title="Toggle larger text"
              aria-pressed={largeText}
              className={`p-2 rounded-lg border text-xs font-medium transition-colors min-w-[38px] min-h-[38px] flex items-center justify-center ${
                largeText
                  ? 'border-[#123D35] bg-[#123D35] text-white'
                  : 'border-[#DCE6DF] text-[#123D35] hover:bg-[#E5F1E8]'
              }`}
            >
              <Type className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setHighContrast(!highContrast)}
              title="Toggle high contrast mode"
              aria-pressed={highContrast}
              className={`hidden sm:flex p-2 rounded-lg border text-xs font-medium transition-colors min-w-[38px] min-h-[38px] items-center justify-center ${
                highContrast
                  ? 'border-[#123D35] bg-[#123D35] text-white'
                  : 'border-[#DCE6DF] text-[#123D35] hover:bg-[#E5F1E8]'
              }`}
            >
              <Eye className="w-4 h-4" />
            </button>

            {/* Notifications popover */}
            <div className="relative">
              <button
                type="button"
                onClick={openNotifications}
                aria-label="Notifications"
                className="relative p-2 rounded-lg border border-[#DCE6DF] text-[#123D35] hover:bg-[#E5F1E8] min-w-[38px] min-h-[38px] flex items-center justify-center"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D49A55] text-[#123D35] text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white rounded-xl border border-[#DCE6DF] shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#DCE6DF] flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#123D35]">Notifications</span>
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-medium text-[#123D35] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EEF2EF]">
                    {notifs.length === 0 ? (
                      <p className="p-4 text-sm text-[#24332D]/60">No notifications yet.</p>
                    ) : (
                      notifs.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3.5 text-sm ${n.isRead ? 'bg-white' : 'bg-[#E5F1E8]/55'}`}
                        >
                          <p className="font-semibold text-[#123D35]">{n.title}</p>
                          <p className="text-xs text-[#24332D]/75 mt-1">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Quiet prototype notice bar */}
        <div className="bg-[#F5E6C8]/70 border-b border-[#E6D3AB] px-4 sm:px-6 lg:px-8 py-1.5 text-xs text-[#24332D]">
          {strings.emergencyBanner}
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
