import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  INITIAL_DISCOUNT_CODES,
  INITIAL_PRODUCTS,
  INITIAL_SAMPLE_REVIEWS,
  INITIAL_SETTINGS,
} from '../data/catalog';
import {
  CHECKOUT_REDIRECT_STORAGE_KEY,
  IS_CLERK_CONFIGURED,
  sanitizeRedirectPath,
} from '../config/clerk';
import {
  getLocalOrders,
  getLocalUsers,
  safeFetchJson,
  saveLocalUsers,
  type LocalStoredUser,
} from '../utils/api';
import type {
  CartItem,
  Category,
  DiscountCode,
  Order,
  Product,
  SampleReview,
  SavedAddress,
  SavedPaymentMethod,
  StoreContent,
  StoreSettings,
  UserAccount,
} from '../types';

interface ToastState {
  id: number;
  message: string;
}

export interface ClerkBridgePayload {
  isLoaded: boolean;
  isSignedIn: boolean;
  clerkUserId?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  imageUrl?: string;
  getToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
  openUserProfile?: () => void;
}

interface StoreContextValue {
  loading: boolean;
  products: Product[];
  categories: Category[];
  storeContent: StoreContent | null;
  settings: StoreSettings;
  sampleReviews: SampleReview[];
  refreshStore: () => Promise<void>;
  // Auth & Saved Customer Account
  clerkEnabled: boolean;
  clerkServerConfigured: boolean;
  user: UserAccount | null;
  authToken: string;
  getAuthToken: () => Promise<string>;
  authLoading: boolean;
  userOrders: Order[];
  applyClerkBridge: (payload: ClerkBridgePayload) => void;
  openUserProfile: () => void;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    consentAccepted: boolean;
    marketingOptIn: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  refreshAccount: () => Promise<void>;
  updateProfile: (
    fullName: string,
    phone: string,
    marketingOptIn?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  addSavedAddress: (
    addr: Omit<SavedAddress, 'id'>
  ) => Promise<{ ok: boolean; error?: string }>;
  updateSavedAddress: (
    id: string,
    patch: Partial<SavedAddress>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteSavedAddress: (id: string) => Promise<void>;
  addSavedPaymentMethod: (
    pm: Omit<SavedPaymentMethod, 'id'>
  ) => Promise<{ ok: boolean; error?: string }>;
  updateSavedPaymentMethod: (
    id: string,
    patch: Partial<SavedPaymentMethod>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteSavedPaymentMethod: (id: string) => Promise<void>;
  // Cart & Wishlist
  cart: CartItem[];
  wishlist: string[];
  cartCount: number;
  subtotal: number;
  appliedCoupon: DiscountCode | null;
  discountAmount: number;
  shippingFee: number;
  total: number;
  remainingForFreeShipping: number;
  freeShippingProgress: number;
  addToCart: (
    product: Product,
    quantity?: number,
    size?: string,
    color?: string,
    openDrawer?: boolean
  ) => void;
  updateCartQuantity: (productId: string, size: string, color: string, quantity: number) => void;
  removeFromCart: (productId: string, size: string, color: string) => void;
  clearCart: () => void;
  applyCoupon: (code: string) => Promise<{ ok: boolean; error?: string }>;
  removeCoupon: () => void;
  toggleWishlist: (productId: string) => void;
  isWishlisted: (productId: string) => boolean;
  wishlistAuthPromptOpen: boolean;
  setWishlistAuthPromptOpen: (open: boolean) => void;
  pendingWishlistProductId: string | null;
  checkoutAuthPromptOpen: boolean;
  setCheckoutAuthPromptOpen: (open: boolean) => void;
  checkoutRedirectTarget: string;
  setCheckoutRedirectTarget: (target: string) => void;
  requestCheckout: (target?: string) => boolean;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;
  toast: ToastState | null;
  showToast: (message: string) => void;
}

const CART_STORAGE_KEY = 'ash_treasures_cart_v1';
const WISHLIST_STORAGE_KEY = 'ash_treasures_wishlist_v1';
const USER_TOKEN_STORAGE_KEY = 'ash_treasures_user_token_v1';

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

function toPublicLocalUser(localUser: LocalStoredUser): UserAccount {
  const { password: _pw, ...pub } = localUser;
  return pub;
}

function getLocalOrdersForUser(localUser: UserAccount): Order[] {
  const cleanEmail = (localUser.email || '').trim().toLowerCase();
  return getLocalOrders().filter((o) => {
    if (o.userId) return o.userId === localUser.id;
    const oEmail = (o.customer?.email || '').trim().toLowerCase();
    return Boolean(cleanEmail && oEmail && oEmail === cleanEmail);
  });
}

function mergeGuestCart(base: CartItem[], guest: CartItem[]): CartItem[] {
  const merged = [...base];
  for (const item of guest) {
    if (!item || !item.productId) continue;
    const idx = merged.findIndex(
      (i) =>
        i.productId === item.productId &&
        i.selectedSize === item.selectedSize &&
        i.selectedColor === item.selectedColor
    );
    if (idx > -1) {
      merged[idx] = {
        ...merged[idx],
        quantity: Math.min(25, Math.max(merged[idx].quantity, item.quantity)),
      };
    } else {
      merged.push(item);
    }
  }
  return merged;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [storeContent, setStoreContent] = useState<StoreContent | null>(null);
  const [settings, setSettings] = useState<StoreSettings>(INITIAL_SETTINGS);
  const [sampleReviews, setSampleReviews] = useState<SampleReview[]>(INITIAL_SAMPLE_REVIEWS);

  const [authToken, setAuthToken] = useState<string>(() => {
    if (IS_CLERK_CONFIGURED) return '';
    try {
      return localStorage.getItem(USER_TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [user, setUser] = useState<UserAccount | null>(null);
  const [userOrders, setUserOrders] = useState<Order[]>([]);
  const [clerkServerConfigured, setClerkServerConfigured] = useState<boolean>(false);
  const clerkServerConfiguredRef = useRef<boolean | null>(IS_CLERK_CONFIGURED ? null : false);
  const [authLoading, setAuthLoading] = useState<boolean>(() =>
    IS_CLERK_CONFIGURED ? true : Boolean(authToken)
  );
  const clerkGetTokenRef = useRef<(() => Promise<string | null>) | null>(null);
  const clerkSignOutRef = useRef<(() => Promise<void>) | null>(null);
  const clerkOpenProfileRef = useRef<(() => void) | null>(null);
  const clerkProfileOverlayRef = useRef<{
    clerkUserId?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    imageUrl?: string;
  }>({});
  const hadClerkSessionRef = useRef(false);
  const syncedClerkUserIdRef = useRef<string | null>(null);
  const pendingWishlistProductIdRef = useRef<string | null>(null);
  const cartRef = useRef<CartItem[]>([]);
  const wishlistRef = useRef<string[]>([]);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed.filter((i) => i && typeof i.productId === 'string') as CartItem[])
        : [];
    } catch {
      return [];
    }
  });
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed.filter((id) => typeof id === 'string') as string[])
        : [];
    } catch {
      return [];
    }
  });

  const [appliedCoupon, setAppliedCoupon] = useState<DiscountCode | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [wishlistAuthPromptOpen, setWishlistAuthPromptOpen] = useState(false);
  const [pendingWishlistProductId, setPendingWishlistProductId] = useState<string | null>(null);
  const [checkoutAuthPromptOpen, setCheckoutAuthPromptOpen] = useState(false);
  const [checkoutRedirectTarget, setCheckoutRedirectTarget] = useState('/checkout');
  const [toast, setToast] = useState<ToastState | null>(null);

  const skipNextSyncRef = useRef(false);

  const showToast = useCallback((message: string) => {
    const id = Date.now();
    setToast({ id, message });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  }, []);

  const refreshStore = useCallback(async () => {
    const res = await safeFetchJson<{
      products?: Product[];
      categories?: Category[];
      storeContent?: StoreContent;
      settings?: StoreSettings;
      sampleReviews?: SampleReview[];
    }>('/api/bootstrap', { cache: 'no-store' });
    if (res.ok && res.data) {
      if (Array.isArray(res.data.products)) {
        const liveProducts = res.data.products;
        setProducts(liveProducts);
        // Keep cart item prices aligned with authoritative server-side catalogue prices
        setCart((prev) => {
          let changed = false;
          const next = prev.map((item) => {
            const live = liveProducts.find((p) => p.id === item.productId);
            if (!live) return item;
            if (item.price !== live.price || item.name !== live.name || item.originalPrice !== live.originalPrice) {
              changed = true;
              return {
                ...item,
                price: live.price,
                originalPrice: live.originalPrice,
                name: live.name,
                slug: live.slug,
                image: live.images[0] || item.image,
              };
            }
            return item;
          });
          return changed ? next : prev;
        });
      }
      if (Array.isArray(res.data.categories)) {
        setCategories(res.data.categories);
      }
      if (res.data.storeContent) {
        setStoreContent(res.data.storeContent);
      }
      if (res.data.settings) setSettings(res.data.settings);
      if (Array.isArray(res.data.sampleReviews) && res.data.sampleReviews.length > 0) {
        setSampleReviews(res.data.sampleReviews);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshStore();
    if (IS_CLERK_CONFIGURED) {
      safeFetchJson<{ clerkConfigured?: boolean }>('/api/auth/config', { cache: 'no-store' }).then(
        (cfg) => {
          const configured = cfg.ok && typeof cfg.data?.clerkConfigured === 'boolean'
            ? cfg.data.clerkConfigured
            : false;
          clerkServerConfiguredRef.current = configured;
          setClerkServerConfigured(configured);
        }
      );
    }
  }, [refreshStore]);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  useEffect(() => {
    wishlistRef.current = wishlist;
  }, [wishlist]);

  useEffect(() => {
    pendingWishlistProductIdRef.current = pendingWishlistProductId;
  }, [pendingWishlistProductId]);

  const getAuthToken = useCallback(async (): Promise<string> => {
    if (IS_CLERK_CONFIGURED) {
      if (!clerkGetTokenRef.current) return '';
      try {
        const token = await clerkGetTokenRef.current();
        return token || '';
      } catch {
        return '';
      }
    }
    return authToken;
  }, [authToken]);

  const openUserProfile = useCallback(() => {
    if (IS_CLERK_CONFIGURED && clerkOpenProfileRef.current) {
      clerkOpenProfileRef.current();
    }
  }, []);

  const hydrateFromServerUser = useCallback((serverUser: UserAccount, ordersList: Order[] = []) => {
    skipNextSyncRef.current = true;
    const overlay = IS_CLERK_CONFIGURED ? clerkProfileOverlayRef.current : {};
    const mergedUser: UserAccount = IS_CLERK_CONFIGURED
      ? {
          ...serverUser,
          clerkUserId: serverUser.clerkUserId || overlay.clerkUserId || serverUser.id,
          authProvider: 'clerk',
          imageUrl: overlay.imageUrl || serverUser.imageUrl,
          fullName: serverUser.fullName || overlay.fullName || '',
          email: serverUser.email || overlay.email || '',
          phone: serverUser.phone || overlay.phone || '',
        }
      : serverUser;
    setUser(mergedUser);
    setUserOrders(Array.isArray(ordersList) ? ordersList : []);
    setCart(Array.isArray(serverUser.savedCart) ? serverUser.savedCart : []);
    setWishlist(Array.isArray(serverUser.savedWishlist) ? serverUser.savedWishlist : []);
  }, []);

  const applyClerkBridge = useCallback(
    (payload: ClerkBridgePayload) => {
      clerkGetTokenRef.current = payload.getToken;
      clerkSignOutRef.current = payload.signOut;
      clerkOpenProfileRef.current = payload.openUserProfile || null;

      if (!payload.isLoaded) {
        setAuthLoading(true);
        return;
      }

      // Guard against transient frame right after Google/Apple OAuth where isSignedIn=true before clerkUser populates
      if (payload.isSignedIn && !payload.clerkUserId) {
        setAuthLoading(true);
        return;
      }

      if (!payload.isSignedIn || !payload.clerkUserId) {
        syncedClerkUserIdRef.current = null;
        clerkProfileOverlayRef.current = {};
        if (hadClerkSessionRef.current) {
          hadClerkSessionRef.current = false;
          skipNextSyncRef.current = true;
          setUser(null);
          setUserOrders([]);
          setCart([]);
          setWishlist([]);
          setAppliedCoupon(null);
          setCheckoutAuthPromptOpen(false);
          setWishlistAuthPromptOpen(false);
          setPendingWishlistProductId(null);
        }
        setAuthToken('');
        setAuthLoading(false);
        return;
      }

      // Authenticated via Clerk
      hadClerkSessionRef.current = true;
      clerkProfileOverlayRef.current = {
        clerkUserId: payload.clerkUserId,
        fullName: payload.fullName,
        email: payload.email,
        phone: payload.phone,
        imageUrl: payload.imageUrl,
      };
      setCheckoutAuthPromptOpen(false);
      setWishlistAuthPromptOpen(false);

      // Avoid duplicate sync calls and unnecessary re-render churn for the same Clerk user
      if (syncedClerkUserIdRef.current === payload.clerkUserId) {
        setUser((prev) => {
          if (!prev) return prev;
          const nextImageUrl = payload.imageUrl || prev.imageUrl;
          const nextFullName = prev.fullName || payload.fullName || '';
          const nextEmail = prev.email || payload.email || '';
          if (
            prev.imageUrl === nextImageUrl &&
            prev.fullName === nextFullName &&
            prev.email === nextEmail
          ) {
            return prev;
          }
          return {
            ...prev,
            imageUrl: nextImageUrl,
            fullName: nextFullName,
            email: nextEmail,
          };
        });
        setAuthLoading(false);
        return;
      }

      syncedClerkUserIdRef.current = payload.clerkUserId;
      const pendingId = pendingWishlistProductIdRef.current;
      const pendingWishlist = pendingId
        ? Array.from(new Set([...wishlistRef.current, pendingId]))
        : wishlistRef.current;

      const hydrateClientOnlyClerkUser = () => {
        setPendingWishlistProductId(null);
        setUser({
          id: payload.clerkUserId!,
          clerkUserId: payload.clerkUserId!,
          authProvider: 'clerk',
          fullName: payload.fullName || '',
          email: payload.email || '',
          phone: payload.phone || '',
          imageUrl: payload.imageUrl,
          savedCart: cartRef.current,
          savedWishlist: pendingWishlist,
          savedAddresses: [],
          savedPaymentMethods: [],
          createdAt: new Date().toISOString(),
        });
        setUserOrders([]);
        if (pendingWishlist.length !== wishlistRef.current.length) {
          skipNextSyncRef.current = true;
          setWishlist(pendingWishlist);
        }
        setAuthLoading(false);
      };

      // If we already know the server doesn't have CLERK_SECRET_KEY yet, hydrate instantly with zero 401 flash
      if (clerkServerConfiguredRef.current === false) {
        hydrateClientOnlyClerkUser();
        return;
      }

      setAuthLoading(true);

      Promise.resolve()
        .then(async () => {
          let serverHasSecret = clerkServerConfiguredRef.current;
          if (serverHasSecret === null) {
            const cfg = await safeFetchJson<{ clerkConfigured?: boolean }>('/api/auth/config', {
              cache: 'no-store',
            });
            serverHasSecret =
              cfg.ok && typeof cfg.data?.clerkConfigured === 'boolean'
                ? cfg.data.clerkConfigured
                : false;
            clerkServerConfiguredRef.current = serverHasSecret;
            setClerkServerConfigured(serverHasSecret);
          }

          if (!serverHasSecret) {
            hydrateClientOnlyClerkUser();
            return;
          }

          const jwt = await payload.getToken();
          if (!jwt) {
            syncedClerkUserIdRef.current = null;
            setAuthLoading(false);
            return;
          }
          const res = await safeFetchJson<{ user?: UserAccount; orders?: Order[] }>(
            '/api/auth/sync',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${jwt}`,
              },
              body: JSON.stringify({
                guestCart: cartRef.current,
                guestWishlist: pendingWishlist,
              }),
            }
          );
          if (res.ok && res.data?.user) {
            clerkServerConfiguredRef.current = true;
            setClerkServerConfigured(true);
            setPendingWishlistProductId(null);
            hydrateFromServerUser(res.data.user, res.data.orders || []);
          } else {
            syncedClerkUserIdRef.current = null;
          }
        })
        .catch(() => {
          syncedClerkUserIdRef.current = null;
        })
        .finally(() => {
          setAuthLoading(false);
        });
    },
    [hydrateFromServerUser]
  );

  const mutateLocalUser = useCallback(
    (updater: (current: LocalStoredUser) => LocalStoredUser): UserAccount | null => {
      if (IS_CLERK_CONFIGURED || !authToken.startsWith('local-user:')) return null;
      const targetId = authToken.slice('local-user:'.length);
      const users = getLocalUsers();
      const idx = users.findIndex((u) => u.id === targetId);
      if (idx === -1) return null;
      const updated = updater(users[idx]);
      users[idx] = updated;
      saveLocalUsers(users);
      const pub = toPublicLocalUser(updated);
      setUser(pub);
      return pub;
    },
    [authToken]
  );

  const refreshAccount = useCallback(async () => {
    if (IS_CLERK_CONFIGURED) {
      if (!hadClerkSessionRef.current || !clerkGetTokenRef.current || !clerkServerConfiguredRef.current) {
        setAuthLoading(false);
        return;
      }
      const token = await getAuthToken();
      if (!token) {
        setAuthLoading(false);
        return;
      }
      try {
        const res = await safeFetchJson<{ user?: UserAccount; orders?: Order[] }>('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && res.data?.user) {
          hydrateFromServerUser(res.data.user, res.data.orders || []);
        }
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    if (!authToken) {
      setUser(null);
      setUserOrders([]);
      setAuthLoading(false);
      return;
    }

    if (authToken.startsWith('local-user:')) {
      const targetId = authToken.slice('local-user:'.length);
      const found = getLocalUsers().find((u) => u.id === targetId);
      if (found) {
        const pub = toPublicLocalUser(found);
        hydrateFromServerUser(pub, getLocalOrdersForUser(pub));
      } else {
        localStorage.removeItem(USER_TOKEN_STORAGE_KEY);
        setAuthToken('');
        setUser(null);
        setUserOrders([]);
      }
      setAuthLoading(false);
      return;
    }

    setAuthLoading(true);
    try {
      const res = await safeFetchJson<{ user?: UserAccount; orders?: Order[] }>('/api/auth/me', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401 || (res.isJson && res.status === 404)) {
        localStorage.removeItem(USER_TOKEN_STORAGE_KEY);
        setAuthToken('');
        setUser(null);
        setUserOrders([]);
        return;
      }
      if (res.ok && res.data?.user) {
        hydrateFromServerUser(res.data.user, res.data.orders || []);
      }
    } finally {
      setAuthLoading(false);
    }
  }, [authToken, hydrateFromServerUser]);

  useEffect(() => {
    refreshAccount();
  }, [refreshAccount]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {
      // ignore
    }
  }, [wishlist]);

  // Persist cart & wishlist whenever logged-in user modifies them
  useEffect(() => {
    if (!user) return;
    if (IS_CLERK_CONFIGURED && !clerkServerConfigured) return;
    if (!IS_CLERK_CONFIGURED && !authToken) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }
    if (!IS_CLERK_CONFIGURED && authToken.startsWith('local-user:')) {
      const targetId = authToken.slice('local-user:'.length);
      const users = getLocalUsers();
      const idx = users.findIndex((u) => u.id === targetId);
      if (idx > -1) {
        users[idx] = { ...users[idx], savedCart: cart, savedWishlist: wishlist };
        saveLocalUsers(users);
      }
      return;
    }
    const timer = window.setTimeout(async () => {
      const token = await getAuthToken();
      if (!token) return;
      fetch('/api/account/cart', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ cart, wishlist }),
      }).catch(() => {});
    }, 250);
    return () => window.clearTimeout(timer);
  }, [cart, wishlist, authToken, user, getAuthToken, clerkServerConfigured]);

  const login = useCallback(
    async (email: string, password: string) => {
      const mergedWishlist = pendingWishlistProductId
        ? Array.from(new Set([...wishlist, pendingWishlistProductId]))
        : wishlist;

      const res = await safeFetchJson<{
        token?: string;
        user?: UserAccount;
        orders?: Order[];
        error?: string;
      }>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          guestCart: cart,
          guestWishlist: mergedWishlist,
        }),
      });

      if (!res.isStaticFallback) {
        if (!res.ok || !res.data?.token || !res.data?.user) {
          return { ok: false, error: res.error || 'Could not sign in.' };
        }
        localStorage.setItem(USER_TOKEN_STORAGE_KEY, res.data.token);
        setAuthToken(res.data.token);
        setPendingWishlistProductId(null);
        setWishlistAuthPromptOpen(false);
        setCheckoutAuthPromptOpen(false);
        hydrateFromServerUser(res.data.user, res.data.orders || []);
        showToast(`Welcome back, ${res.data.user.fullName.split(' ')[0]}`);
        return { ok: true };
      }

      // Static Vercel CDN fallback using browser storage
      const cleanEmail = email.trim().toLowerCase();
      const users = getLocalUsers();
      const idx = users.findIndex((u) => u.email.toLowerCase() === cleanEmail);
      if (idx === -1 || users[idx].password !== password) {
        return { ok: false, error: 'Invalid email address or password.' };
      }
      const nextUser: LocalStoredUser = {
        ...users[idx],
        savedCart: mergeGuestCart(users[idx].savedCart || [], cart),
        savedWishlist: Array.from(new Set([...(users[idx].savedWishlist || []), ...mergedWishlist])),
      };
      users[idx] = nextUser;
      saveLocalUsers(users);

      const localToken = `local-user:${nextUser.id}`;
      const pub = toPublicLocalUser(nextUser);
      localStorage.setItem(USER_TOKEN_STORAGE_KEY, localToken);
      setAuthToken(localToken);
      setPendingWishlistProductId(null);
      setWishlistAuthPromptOpen(false);
      setCheckoutAuthPromptOpen(false);
      hydrateFromServerUser(pub, getLocalOrdersForUser(pub));
      showToast(`Welcome back, ${pub.fullName.split(' ')[0]}`);
      return { ok: true };
    },
    [cart, wishlist, pendingWishlistProductId, hydrateFromServerUser, showToast]
  );

  const register = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      phone: string;
      password: string;
      consentAccepted: boolean;
      marketingOptIn: boolean;
    }) => {
      const mergedWishlist = pendingWishlistProductId
        ? Array.from(new Set([...wishlist, pendingWishlistProductId]))
        : wishlist;

      const res = await safeFetchJson<{
        token?: string;
        user?: UserAccount;
        orders?: Order[];
        error?: string;
      }>('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          guestCart: cart,
          guestWishlist: mergedWishlist,
        }),
      });

      if (!res.isStaticFallback) {
        if (!res.ok || !res.data?.token || !res.data?.user) {
          return { ok: false, error: res.error || 'Could not create account.' };
        }
        localStorage.setItem(USER_TOKEN_STORAGE_KEY, res.data.token);
        setAuthToken(res.data.token);
        setPendingWishlistProductId(null);
        setWishlistAuthPromptOpen(false);
        setCheckoutAuthPromptOpen(false);
        hydrateFromServerUser(res.data.user, res.data.orders || []);
        showToast(`Account created for ${res.data.user.fullName.split(' ')[0]}`);
        return { ok: true };
      }

      if (!payload.consentAccepted) {
        return {
          ok: false,
          error: 'Please accept the Terms & Conditions and Privacy Policy to create an account.',
        };
      }

      const cleanEmail = payload.email.trim().toLowerCase();
      const users = getLocalUsers();
      if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return { ok: false, error: 'An account with this email already exists.' };
      }

      const nowIso = new Date().toISOString();
      const agreedToMarketing = payload.marketingOptIn === true;

      const newUser: LocalStoredUser = {
        id: `user-${Date.now()}`,
        fullName: payload.fullName.trim(),
        email: cleanEmail,
        phone: payload.phone.trim(),
        password: payload.password,
        consentAccepted: true,
        consentTimestamp: nowIso,
        marketingOptIn: agreedToMarketing,
        marketingOptInAt: agreedToMarketing ? nowIso : undefined,
        savedAddresses: [],
        savedPaymentMethods: [],
        savedCart: cart,
        savedWishlist: mergedWishlist,
        createdAt: nowIso,
      };
      saveLocalUsers([newUser, ...users]);

      const localToken = `local-user:${newUser.id}`;
      const pub = toPublicLocalUser(newUser);
      localStorage.setItem(USER_TOKEN_STORAGE_KEY, localToken);
      setAuthToken(localToken);
      setPendingWishlistProductId(null);
      setWishlistAuthPromptOpen(false);
      setCheckoutAuthPromptOpen(false);
      hydrateFromServerUser(pub, getLocalOrdersForUser(pub));
      showToast(`Account created for ${pub.fullName.split(' ')[0]}`);
      return { ok: true };
    },
    [cart, wishlist, pendingWishlistProductId, hydrateFromServerUser, showToast]
  );

  const logout = useCallback(() => {
    if (IS_CLERK_CONFIGURED && clerkSignOutRef.current) {
      void clerkSignOutRef.current();
      skipNextSyncRef.current = true;
      setUser(null);
      setUserOrders([]);
      setCart([]);
      setWishlist([]);
      setAppliedCoupon(null);
      setCheckoutAuthPromptOpen(false);
      setWishlistAuthPromptOpen(false);
      setPendingWishlistProductId(null);
      showToast('Signed out — your saved cart & addresses remain stored in your account');
      return;
    }
    localStorage.removeItem(USER_TOKEN_STORAGE_KEY);
    skipNextSyncRef.current = true;
    setAuthToken('');
    setUser(null);
    setUserOrders([]);
    setCart([]);
    setWishlist([]);
    setAppliedCoupon(null);
    setCheckoutAuthPromptOpen(false);
    setWishlistAuthPromptOpen(false);
    setPendingWishlistProductId(null);
    showToast('Signed out — your saved cart & addresses remain stored in your account');
  }, [showToast]);

  const updateProfile = useCallback(
    async (fullName: string, phone: string, marketingOptIn?: boolean) => {
      const token = await getAuthToken();
      if (!token) return { ok: false, error: 'Not authenticated' };
      if (!IS_CLERK_CONFIGURED && token.startsWith('local-user:')) {
        mutateLocalUser((curr) => ({
          ...curr,
          fullName: fullName.trim(),
          phone: phone.trim(),
          ...(typeof marketingOptIn === 'boolean'
            ? {
                marketingOptIn,
                marketingOptInAt: marketingOptIn
                  ? curr.marketingOptInAt || new Date().toISOString()
                  : undefined,
              }
            : {}),
        }));
        showToast('Profile updated');
        return { ok: true };
      }
      const res = await safeFetchJson<{ user?: UserAccount }>('/api/account/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fullName, phone, marketingOptIn }),
      });
      if (!res.ok || !res.data?.user) return { ok: false, error: res.error || 'Could not update profile.' };
      setUser((prev) => ({ ...res.data!.user!, imageUrl: prev?.imageUrl || res.data!.user!.imageUrl }));
      showToast('Profile updated');
      return { ok: true };
    },
    [getAuthToken, mutateLocalUser, showToast]
  );

  const addSavedAddress = useCallback(
    async (addr: Omit<SavedAddress, 'id'>) => {
      const token = await getAuthToken();
      if (!token) return { ok: false, error: 'Not authenticated' };
      if (!IS_CLERK_CONFIGURED && token.startsWith('local-user:')) {
        mutateLocalUser((curr) => {
          const base = addr.isDefault
            ? curr.savedAddresses.map((a) => ({ ...a, isDefault: false }))
            : curr.savedAddresses;
          return {
            ...curr,
            savedAddresses: [...base, { ...addr, id: `addr-${Date.now()}` }],
          };
        });
        showToast('Address saved to your account');
        return { ok: true };
      }
      const res = await safeFetchJson<{ user?: UserAccount }>('/api/account/addresses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(addr),
      });
      if (!res.ok || !res.data?.user) return { ok: false, error: res.error || 'Could not save address.' };
      setUser((prev) => ({ ...res.data!.user!, imageUrl: prev?.imageUrl || res.data!.user!.imageUrl }));
      showToast('Address saved to your account');
      return { ok: true };
    },
    [getAuthToken, mutateLocalUser, showToast]
  );

  const updateSavedAddress = useCallback(
    async (id: string, patch: Partial<SavedAddress>) => {
      const token = await getAuthToken();
      if (!token) return { ok: false, error: 'Not authenticated' };
      if (!IS_CLERK_CONFIGURED && token.startsWith('local-user:')) {
        mutateLocalUser((curr) => ({
          ...curr,
          savedAddresses: curr.savedAddresses.map((a) => {
            if (a.id === id) return { ...a, ...patch };
            return patch.isDefault ? { ...a, isDefault: false } : a;
          }),
        }));
        showToast('Address updated');
        return { ok: true };
      }
      const res = await safeFetchJson<{ user?: UserAccount }>(`/api/account/addresses/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok || !res.data?.user) return { ok: false, error: res.error || 'Could not update address.' };
      setUser((prev) => ({ ...res.data!.user!, imageUrl: prev?.imageUrl || res.data!.user!.imageUrl }));
      showToast('Address updated');
      return { ok: true };
    },
    [getAuthToken, mutateLocalUser, showToast]
  );

  const deleteSavedAddress = useCallback(
    async (id: string) => {
      const token = await getAuthToken();
      if (!token) return;
      if (!IS_CLERK_CONFIGURED && token.startsWith('local-user:')) {
        mutateLocalUser((curr) => ({
          ...curr,
          savedAddresses: curr.savedAddresses.filter((a) => a.id !== id),
        }));
        showToast('Address removed');
        return;
      }
      const res = await safeFetchJson<{ user?: UserAccount }>(`/api/account/addresses/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && res.data?.user) {
        setUser((prev) => ({ ...res.data!.user!, imageUrl: prev?.imageUrl || res.data!.user!.imageUrl }));
        showToast('Address removed');
      }
    },
    [getAuthToken, mutateLocalUser, showToast]
  );

  const addSavedPaymentMethod = useCallback(
    async (pm: Omit<SavedPaymentMethod, 'id'>) => {
      const token = await getAuthToken();
      if (!token) return { ok: false, error: 'Not authenticated' };
      if (!IS_CLERK_CONFIGURED && token.startsWith('local-user:')) {
        mutateLocalUser((curr) => {
          const base = pm.isDefault
            ? curr.savedPaymentMethods.map((p) => ({ ...p, isDefault: false }))
            : curr.savedPaymentMethods;
          return {
            ...curr,
            savedPaymentMethods: [...base, { ...pm, id: `pm-${Date.now()}` }],
          };
        });
        showToast('Payment method saved');
        return { ok: true };
      }
      const res = await safeFetchJson<{ user?: UserAccount }>('/api/account/payment-methods', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(pm),
      });
      if (!res.ok || !res.data?.user) return { ok: false, error: res.error || 'Could not save payment method.' };
      setUser((prev) => ({ ...res.data!.user!, imageUrl: prev?.imageUrl || res.data!.user!.imageUrl }));
      showToast('Payment method saved');
      return { ok: true };
    },
    [getAuthToken, mutateLocalUser, showToast]
  );

  const updateSavedPaymentMethod = useCallback(
    async (id: string, patch: Partial<SavedPaymentMethod>) => {
      const token = await getAuthToken();
      if (!token) return { ok: false, error: 'Not authenticated' };
      if (!IS_CLERK_CONFIGURED && token.startsWith('local-user:')) {
        mutateLocalUser((curr) => ({
          ...curr,
          savedPaymentMethods: curr.savedPaymentMethods.map((p) => {
            if (p.id === id) return { ...p, ...patch };
            return patch.isDefault ? { ...p, isDefault: false } : p;
          }),
        }));
        showToast('Default payment method updated');
        return { ok: true };
      }
      const res = await safeFetchJson<{ user?: UserAccount }>(`/api/account/payment-methods/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok || !res.data?.user) return { ok: false, error: res.error || 'Could not update payment method.' };
      setUser((prev) => ({ ...res.data!.user!, imageUrl: prev?.imageUrl || res.data!.user!.imageUrl }));
      showToast('Default payment method updated');
      return { ok: true };
    },
    [getAuthToken, mutateLocalUser, showToast]
  );

  const deleteSavedPaymentMethod = useCallback(
    async (id: string) => {
      const token = await getAuthToken();
      if (!token) return;
      if (!IS_CLERK_CONFIGURED && token.startsWith('local-user:')) {
        mutateLocalUser((curr) => ({
          ...curr,
          savedPaymentMethods: curr.savedPaymentMethods.filter((p) => p.id !== id),
        }));
        showToast('Payment method removed');
        return;
      }
      const res = await safeFetchJson<{ user?: UserAccount }>(`/api/account/payment-methods/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && res.data?.user) {
        setUser((prev) => ({ ...res.data!.user!, imageUrl: prev?.imageUrl || res.data!.user!.imageUrl }));
        showToast('Payment method removed');
      }
    },
    [getAuthToken, mutateLocalUser, showToast]
  );

  const addToCart = useCallback(
    (product: Product, quantity = 1, size?: string, color?: string, openDrawer = true) => {
      const sizes = Array.isArray(product.sizes) ? product.sizes : [];
      const colors = Array.isArray(product.colors) ? product.colors : [];
      const images = Array.isArray(product.images) ? product.images : [];
      const selectedSize = size || sizes[0] || 'Standard';
      const selectedColor = color || colors[0] || 'Natural';
      setCart((prev) => {
        const idx = prev.findIndex(
          (i) =>
            i.productId === product.id &&
            i.selectedSize === selectedSize &&
            i.selectedColor === selectedColor
        );
        if (idx > -1) {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            quantity: Math.min(product.stock || 20, next[idx].quantity + quantity),
          };
          return next;
        }
        return [
          ...prev,
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            image: images[0] || '',
            gemstone: product.gemstone,
            price: product.price,
            originalPrice: product.originalPrice,
            quantity,
            selectedSize,
            selectedColor,
          },
        ];
      });
      showToast(`Added "${product.name}" to your bag`);
      if (openDrawer) setCartOpen(true);
    },
    [showToast]
  );

  const updateCartQuantity = useCallback(
    (productId: string, size: string, color: string, quantity: number) => {
      if (quantity <= 0) {
        setCart((prev) =>
          prev.filter(
            (i) => !(i.productId === productId && i.selectedSize === size && i.selectedColor === color)
          )
        );
        return;
      }
      setCart((prev) =>
        prev.map((i) =>
          i.productId === productId && i.selectedSize === size && i.selectedColor === color
            ? { ...i, quantity: Math.min(25, quantity) }
            : i
        )
      );
    },
    []
  );

  const removeFromCart = useCallback((productId: string, size: string, color: string) => {
    setCart((prev) =>
      prev.filter(
        (i) => !(i.productId === productId && i.selectedSize === size && i.selectedColor === color)
      )
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setAppliedCoupon(null);
  }, []);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart]
  );

  const discountAmount = useMemo(() => {
    if (!appliedCoupon || subtotal < appliedCoupon.minOrderAmount) return 0;
    if (appliedCoupon.type === 'percentage') {
      return Math.min(subtotal, Math.round((subtotal * appliedCoupon.value) / 100));
    }
    return Math.min(subtotal, appliedCoupon.value);
  }, [appliedCoupon, subtotal]);

  const discountedSubtotal = Math.max(0, subtotal - discountAmount);

  const shippingFee = useMemo(() => {
    if (cart.length === 0) return 0;
    return discountedSubtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
  }, [cart.length, discountedSubtotal, settings.freeShippingThreshold, settings.shippingFee]);

  const total = discountedSubtotal + shippingFee;

  const remainingForFreeShipping = Math.max(0, settings.freeShippingThreshold - discountedSubtotal);
  const freeShippingProgress = Math.min(
    100,
    Math.round((discountedSubtotal / Math.max(1, settings.freeShippingThreshold)) * 100)
  );

  const applyCoupon = useCallback(
    async (code: string) => {
      const cleanCode = code.trim().toUpperCase();
      const res = await safeFetchJson<{ coupon?: DiscountCode; error?: string }>(
        '/api/coupons/validate',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleanCode, subtotal }),
        }
      );

      if (!res.isStaticFallback) {
        if (!res.ok || !res.data?.coupon) {
          return { ok: false, error: res.error || 'Unable to apply code.' };
        }
        setAppliedCoupon(res.data.coupon);
        showToast(`Discount code ${res.data.coupon.code} applied`);
        return { ok: true };
      }

      const found = INITIAL_DISCOUNT_CODES.find(
        (c) => c.code.toUpperCase() === cleanCode && c.active
      );
      if (!found) {
        return { ok: false, error: 'Promo code not recognized or expired.' };
      }
      if (subtotal < found.minOrderAmount) {
        return {
          ok: false,
          error: `Requires a minimum order of ${formatPKR(found.minOrderAmount)}.`,
        };
      }
      setAppliedCoupon(found);
      showToast(`Discount code ${found.code} applied`);
      return { ok: true };
    },
    [subtotal, showToast]
  );

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
  }, []);

  const toggleWishlist = useCallback(
    (productId: string) => {
      if (!user) {
        setPendingWishlistProductId(productId);
        setWishlistAuthPromptOpen(true);
        showToast('Login to save your wishlist so that we can remind you what you want');
        return;
      }
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        if (exists) {
          showToast('Removed from Wishlist');
          return prev.filter((id) => id !== productId);
        }
        showToast('Saved to Wishlist');
        return [...prev, productId];
      });
    },
    [user, showToast]
  );

  const isWishlisted = useCallback(
    (productId: string) => Boolean(user && wishlist.includes(productId)),
    [user, wishlist]
  );

  const requestCheckout = useCallback(
    (target = '/checkout'): boolean => {
      const safeTarget = sanitizeRedirectPath(target, '/checkout');
      if (user && (IS_CLERK_CONFIGURED || authToken)) {
        return true;
      }
      try {
        sessionStorage.setItem(CHECKOUT_REDIRECT_STORAGE_KEY, safeTarget);
      } catch {
        // ignore sessionStorage quota errors
      }
      setCheckoutRedirectTarget(safeTarget);
      setCheckoutAuthPromptOpen(true);
      showToast('Sign in or create an account to continue with your order.');
      return false;
    },
    [user, authToken, showToast]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  return (
    <StoreContext.Provider
      value={{
        loading,
        products,
        categories,
        storeContent,
        settings,
        sampleReviews,
        refreshStore,
        clerkEnabled: IS_CLERK_CONFIGURED,
        clerkServerConfigured,
        user,
        authToken,
        getAuthToken,
        authLoading,
        userOrders,
        applyClerkBridge,
        openUserProfile,
        login,
        register,
        logout,
        refreshAccount,
        updateProfile,
        addSavedAddress,
        updateSavedAddress,
        deleteSavedAddress,
        addSavedPaymentMethod,
        updateSavedPaymentMethod,
        deleteSavedPaymentMethod,
        cart,
        wishlist,
        cartCount,
        subtotal,
        appliedCoupon,
        discountAmount,
        shippingFee,
        total,
        remainingForFreeShipping,
        freeShippingProgress,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        applyCoupon,
        removeCoupon,
        toggleWishlist,
        isWishlisted,
        wishlistAuthPromptOpen,
        setWishlistAuthPromptOpen,
        pendingWishlistProductId,
        checkoutAuthPromptOpen,
        setCheckoutAuthPromptOpen,
        checkoutRedirectTarget,
        setCheckoutRedirectTarget,
        requestCheckout,
        cartOpen,
        setCartOpen,
        searchOpen,
        setSearchOpen,
        quickViewProduct,
        setQuickViewProduct,
        toast,
        showToast,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

export function formatPKR(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-PK')}`;
}
