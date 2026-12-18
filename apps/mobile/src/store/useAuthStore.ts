import { loadWishlist } from './useWishlist';
import { useDraftStore } from './useDraftStore';
import { changeAlerts } from '../lib/orderAlerts';
import { loadCart } from './useCartStore';
import { create } from 'zustand';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export interface AuthState {
  session: Session | null;
  user: User | null;
  role: string;
  hasCompletedOnboarding: boolean;
  isLoading: boolean;
  setSession: (session: Session | null) => void;
  setRole: (role: string) => void;
  setOnboarded: (completed: boolean) => void;
  setLoading: (isLoading: boolean) => void;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  user: null,
  role: '',
  hasCompletedOnboarding: false,
  isLoading: true,

  setSession: (session: Session | null) => {
    const user = session?.user ?? null;
    if (get().user?.id !== user?.id) useDraftStore.getState().resetDraft();
    void loadCart(user?.id ?? null);
    const role = user
      ? (user?.user_metadata?.role as string) ||
        (user?.app_metadata?.roles as string[])?.[0] ||
        'ARTISAN'
      : '';
    void loadWishlist(user && (role === 'BUYER' || role === 'B2B_BUYER') ? user.id : null, session?.access_token);
    const hasCompletedOnboarding = !!user?.user_metadata?.onboarded;

    set({
      session,
      user,
      role,
      hasCompletedOnboarding,
      isLoading: false,
    });
  },

  setRole: (role: string) => {
    const { session } = get();
    void loadWishlist(session && (role === 'BUYER' || role === 'B2B_BUYER') ? session.user.id : null, session?.access_token);
    set({ role });
  },

  setOnboarded: (hasCompletedOnboarding: boolean) =>
    set({ hasCompletedOnboarding }),

  setLoading: (isLoading: boolean) => set({ isLoading }),

  signOut: async () => {
    try {
      const session = get().session;
      if (session) await changeAlerts(session.user.id, session.access_token, 'en', false).catch(() => {});
      await supabase.auth.signOut();
    } catch (error) {
      console.error('Error during signOut:', error);
    }
    useDraftStore.getState().resetDraft();
    void loadWishlist(null);
    void loadCart(null);
    // Always clear local state (the onAuthStateChange listener may
    // already have done this, but we guarantee it here as a fallback).
    set({
      session: null,
      user: null,
      role: '',
      hasCompletedOnboarding: false,
      isLoading: false,
    });
  },
}));
