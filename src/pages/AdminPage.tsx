import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { SeoHead } from '../components/SeoHead';
import { IS_CLERK_CONFIGURED } from '../config/clerk';
import { useStore } from '../context/StoreContext';
import { AdminShell } from '../components/admin/AdminShell';
import {
  adminFetch,
  setAdminClerkTokenGetter,
  setAdminUnauthorizedHandler,
} from '../components/admin/adminApi';
import {
  ADMIN_SECTIONS,
  type AdminOverviewData,
  type AdminSectionId,
} from '../components/admin/types';
import { DashboardOverviewSection } from '../components/admin/DashboardOverviewSection';
import { ProductsSection } from '../components/admin/ProductsSection';
import { CategoriesSection } from '../components/admin/CategoriesSection';
import { MediaLibrarySection } from '../components/admin/MediaLibrarySection';
import { InventorySection } from '../components/admin/InventorySection';
import { OrdersSection } from '../components/admin/OrdersSection';
import { CustomersSection } from '../components/admin/CustomersSection';
import { HomepageContentSection } from '../components/admin/HomepageContentSection';
import { PromotionsSection } from '../components/admin/PromotionsSection';
import { AnalyticsSection } from '../components/admin/AnalyticsSection';
import { StoreSettingsSection } from '../components/admin/StoreSettingsSection';
import { ActivityLogsSection } from '../components/admin/ActivityLogsSection';

const VALID_SECTION_IDS = new Set<AdminSectionId>(ADMIN_SECTIONS.map((s) => s.id));

function ClerkAdminTokenBridge({ onReady }: { onReady: () => void }) {
  const { isLoaded, getToken } = useAuth();

  useEffect(() => {
    setAdminClerkTokenGetter(() => getToken());
    if (isLoaded) {
      onReady();
    }
    return () => setAdminClerkTokenGetter(null);
  }, [isLoaded, getToken, onReady]);

  return null;
}

export function AdminPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const { refreshStore, showToast } = useStore();

  const activeSection: AdminSectionId =
    section && VALID_SECTION_IDS.has(section as AdminSectionId)
      ? (section as AdminSectionId)
      : 'dashboard';

  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [clerkReady, setClerkReady] = useState(!IS_CLERK_CONFIGURED);

  const handleClerkReady = useCallback(() => {
    setClerkReady(true);
  }, []);

  useEffect(() => {
    setAdminUnauthorizedHandler(() => {
      navigate('/admin/login', { replace: true });
    });
    return () => setAdminUnauthorizedHandler(null);
  }, [navigate]);

  const loadOverview = useCallback(
    async (isBackground = false) => {
      if (isBackground) setRefreshing(true);
      else setLoading(true);
      setLoadError('');

      const res = await adminFetch<AdminOverviewData>('/api/admin/overview');
      if (!res.ok) {
        if (res.status === 401) {
          navigate('/admin/login', { replace: true });
          return;
        }
        setLoadError(res.error || 'Could not load dashboard data.');
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (res.data) {
        setData(res.data);
      }
      setLoading(false);
      setRefreshing(false);
    },
    [navigate]
  );

  useEffect(() => {
    if (!clerkReady) return;
    loadOverview(false);
  }, [clerkReady, loadOverview]);

  const handleSelectSection = (id: AdminSectionId) => {
    navigate(id === 'dashboard' ? '/admin' : `/admin/${id}`);
  };

  const handleChanged = async (message: string, syncStorefront = true) => {
    showToast(message);
    await loadOverview(true);
    if (syncStorefront) {
      await refreshStore();
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    await adminFetch(
      '/api/admin/auth/logout',
      { method: 'POST' },
      { suppressUnauthorizedRedirect: true }
    );
    setLoggingOut(false);
    setData(null);
    navigate('/admin/login?logged_out=1', { replace: true });
  };

  const clerkBridge = IS_CLERK_CONFIGURED ? (
    <ClerkAdminTokenBridge onReady={handleClerkReady} />
  ) : null;

  if (loading) {
    return (
      <>
        {clerkBridge}
        <div className="min-h-screen bg-[#F8F5EF] flex items-center justify-center px-4">
          <div className="text-center space-y-3">
            <p className="font-brand text-xl text-[#263B32]">Ash &amp; Treasures</p>
            <div className="w-7 h-7 rounded-full border-2 border-[#E8DDCC] border-t-[#263B32] animate-spin mx-auto" />
            <p className="text-xs text-[#57534E]">Verifying administrator session...</p>
          </div>
        </div>
      </>
    );
  }

  if (!data) {
    return (
      <>
        {clerkBridge}
        <div className="min-h-screen bg-[#F8F5EF] flex items-center justify-center px-4">
          <div className="max-w-md w-full bg-white border border-[#E8DDCC] rounded-2xl p-6 text-center space-y-4">
            <h1 className="font-serif text-xl text-[#263B32]">Unable to Load Admin Panel</h1>
            <p className="text-sm text-[#57534E]">{loadError || 'Please sign in again.'}</p>
            <button
              type="button"
              onClick={() => navigate('/admin/login', { replace: true })}
              className="min-h-[44px] px-5 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold"
            >
              Go to Admin Sign In
            </button>
          </div>
        </div>
      </>
    );
  }

  const badgeCounts: Partial<Record<AdminSectionId, number>> = {
    orders: data.analytics.pendingOrders,
    inventory: data.analytics.lowStockCount + data.analytics.outOfStockCount,
  };

  return (
    <>
      {clerkBridge}
      <SeoHead
        title="Admin Panel — Ash & Treasures"
        description="Private management workspace for Ash & Treasures."
        noIndex
      />
      <AdminShell
        activeSection={activeSection}
        adminEmail={data.adminEmail}
        adminRole={data.adminRole}
        onSelectSection={handleSelectSection}
        onRefresh={() => loadOverview(true)}
        onLogout={handleLogout}
        refreshing={refreshing}
        loggingOut={loggingOut}
        badgeCounts={badgeCounts}
      >
        {activeSection === 'dashboard' && (
          <DashboardOverviewSection data={data} onNavigate={handleSelectSection} />
        )}
        {activeSection === 'products' && (
          <ProductsSection
            products={data.products}
            categories={data.categories}
            maxImageMb={data.envStatus.maxImageUploadMb}
            maxVideoMb={data.envStatus.maxVideoUploadMb}
            onChanged={(msg) => handleChanged(msg, true)}
          />
        )}
        {activeSection === 'categories' && (
          <CategoriesSection
            categories={data.categories}
            products={data.products}
            onChanged={(msg) => handleChanged(msg, true)}
          />
        )}
        {activeSection === 'media' && (
          <MediaLibrarySection
            media={data.mediaLibrary}
            storageProvider={data.envStatus.mediaStorageProvider}
            maxImageMb={data.envStatus.maxImageUploadMb}
            maxVideoMb={data.envStatus.maxVideoUploadMb}
            onChanged={(msg) => handleChanged(msg, false)}
          />
        )}
        {activeSection === 'inventory' && (
          <InventorySection
            products={data.products}
            movements={data.stockMovements}
            onChanged={(msg) => handleChanged(msg, true)}
          />
        )}
        {activeSection === 'orders' && (
          <OrdersSection
            orders={data.orders}
            onChanged={(msg) => handleChanged(msg, true)}
          />
        )}
        {activeSection === 'customers' && <CustomersSection customers={data.customers} />}
        {activeSection === 'content' && (
          <HomepageContentSection
            storeContent={data.storeContent}
            products={data.products}
            onChanged={(msg) => handleChanged(msg, true)}
          />
        )}
        {activeSection === 'promotions' && (
          <PromotionsSection
            coupons={data.discountCodes}
            onChanged={(msg) => handleChanged(msg, true)}
          />
        )}
        {activeSection === 'analytics' && (
          <AnalyticsSection analytics={data.analytics} orders={data.orders} />
        )}
        {activeSection === 'settings' && (
          <StoreSettingsSection
            adminRole={data.adminRole}
            settings={data.settings}
            envStatus={data.envStatus}
            returnRequests={data.returnRequests}
            whatsappLogs={data.whatsappLogs}
            contactInquiries={data.contactInquiries}
            onChanged={(msg) => handleChanged(msg, true)}
          />
        )}
        {activeSection === 'logs' && <ActivityLogsSection logs={data.activityLogs} />}
      </AdminShell>
    </>
  );
}
