import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Boxes,
  ExternalLink,
  FolderTree,
  Gem,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShoppingBag,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { ADMIN_SECTIONS, type AdminSectionId } from './types';
import type { AdminRole } from '../../types';

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  staff: 'Staff',
};

interface AdminShellProps {
  activeSection: AdminSectionId;
  adminEmail: string;
  adminRole?: AdminRole;
  onSelectSection: (section: AdminSectionId) => void;
  onRefresh: () => void;
  onLogout: () => void;
  refreshing: boolean;
  loggingOut: boolean;
  badgeCounts?: Partial<Record<AdminSectionId, number>>;
  children: ReactNode;
}

const SECTION_ICONS: Record<AdminSectionId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  products: Gem,
  categories: FolderTree,
  media: ImageIcon,
  inventory: Boxes,
  orders: ShoppingBag,
  customers: Users,
  content: LayoutTemplate,
  promotions: Tag,
  analytics: BarChart3,
  settings: Settings,
  logs: Activity,
};

export function AdminShell({
  activeSection,
  adminEmail,
  adminRole = 'staff',
  onSelectSection,
  onRefresh,
  onLogout,
  refreshing,
  loggingOut,
  badgeCounts = {},
  children,
}: AdminShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const currentMeta = ADMIN_SECTIONS.find((s) => s.id === activeSection) || ADMIN_SECTIONS[0];

  const handleNav = (id: AdminSectionId) => {
    onSelectSection(id);
    setDrawerOpen(false);
  };

  const renderNavItems = () => (
    <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
      {ADMIN_SECTIONS.map((item) => {
        const Icon = SECTION_ICONS[item.id];
        const isActive = item.id === activeSection;
        const count = badgeCounts[item.id];
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleNav(item.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
              isActive
                ? 'bg-[#263B32] text-[#F8F5EF] font-semibold'
                : 'text-[#E8DDCC]/80 hover:text-white hover:bg-white/5 font-normal'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#B69A65]' : 'text-[#E8DDCC]/60'}`}
              />
              <span className="truncate">{item.label}</span>
            </span>
            {typeof count === 'number' && count > 0 && (
              <span className="text-[11px] font-semibold tabular-nums text-[#B69A65] shrink-0">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F8F5EF] text-[#252525] overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#14251E] text-[#F8F5EF] border-r border-[#263B32] sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-white/10">
          <Link to="/admin" className="block space-y-0.5">
            <span className="font-brand text-lg tracking-[0.04em] text-[#F8F5EF] block leading-tight">
              Ash &amp; Treasures
            </span>
            <span className="text-[11px] tracking-[0.14em] uppercase text-[#B69A65] block">
              Admin Workspace
            </span>
          </Link>
        </div>

        {renderNavItems()}

        <div className="p-3 border-t border-white/10 space-y-2">
          <Link
            to="/"
            className="w-full min-h-[40px] flex items-center gap-2.5 px-3 rounded-lg text-xs text-[#E8DDCC]/80 hover:text-white hover:bg-white/5 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#B69A65]" />
            View Live Storefront
          </Link>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-lg text-sm text-[#E8DDCC] hover:text-white hover:bg-white/10 transition-colors disabled:opacity-60"
          >
            <LogOut className="w-4 h-4 text-[#B69A65]" />
            {loggingOut ? 'Signing out...' : 'Logout'}
          </button>
          <div className="px-3 pt-1">
            <p className="text-[11px] text-[#E8DDCC]/75 truncate" title={adminEmail}>
              {adminEmail}
            </p>
            <p className="text-[10px] uppercase tracking-[0.12em] text-[#B69A65]">
              {ROLE_LABELS[adminRole]}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#10251D]/60"
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#14251E] text-[#F8F5EF] flex flex-col h-full shadow-2xl">
            <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-brand text-base tracking-[0.04em] text-[#F8F5EF] block truncate">
                  Ash &amp; Treasures
                </span>
                <span className="text-[11px] tracking-[0.14em] uppercase text-[#B69A65] block">
                  Admin Workspace
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#E8DDCC] hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderNavItems()}

            <div className="p-3 border-t border-white/10 space-y-2">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-lg text-sm text-[#E8DDCC]/85 hover:bg-white/5"
              >
                <ExternalLink className="w-4 h-4 text-[#B69A65]" />
                View Live Storefront
              </Link>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onLogout();
                }}
                disabled={loggingOut}
                className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-lg text-sm text-[#E8DDCC] hover:bg-white/10 disabled:opacity-60"
              >
                <LogOut className="w-4 h-4 text-[#B69A65]" />
                {loggingOut ? 'Signing out...' : 'Logout'}
              </button>
              <div className="px-3">
                <p className="text-[11px] text-[#E8DDCC]/75 truncate">{adminEmail}</p>
                <p className="text-[10px] uppercase tracking-[0.12em] text-[#B69A65]">
                  {ROLE_LABELS[adminRole]}
                </p>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (3-zone minimal) */}
        <header className="sticky top-0 z-30 bg-[#F8F5EF]/95 backdrop-blur-sm border-b border-[#E8DDCC] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-lg text-[#263B32] hover:bg-[#E8DDCC]/50 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-serif text-lg sm:text-xl font-medium text-[#263B32] truncate leading-tight">
                {currentMeta.label}
              </h1>
              <p className="hidden sm:block text-xs text-[#57534E] truncate">
                {currentMeta.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="min-h-[40px] px-3 rounded-lg border border-[#E8DDCC] bg-white text-xs font-semibold text-[#263B32] hover:border-[#B69A65] transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              to="/"
              className="min-h-[40px] px-3 rounded-lg border border-[#E8DDCC] bg-white text-xs font-semibold text-[#263B32] hover:border-[#B69A65] transition-colors inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#B69A65]" />
              <span className="hidden md:inline">Storefront</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
