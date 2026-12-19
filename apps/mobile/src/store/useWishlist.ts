import { create } from 'zustand';
import { getApiBaseUrl } from '../lib/api';
import type { ProductRating } from '../components/Reviews';

export interface Craft {
  id: string;
  title: string;
  category: string;
  craftType?: string | null;
  shortDescription?: string | null;
  artisanName: string;
  artisanRegion?: string | null;
  price?: number | null;
  currency: string;
  thumbnailUrl: string | null;
  marketingUrl?: string | null;
  baseStock?: number;
  buyerCount?: number;
  rating?: ProductRating;
  offer?: { code: string; percent: number } | null;
  baseline?: number | null;
  watchRestock?: boolean;
  priceDropped?: boolean;
  restocked?: boolean;
}

interface State {
  owner: string | null;
  items: Craft[];
  busy: boolean;
  failed: boolean;
  ready: boolean;
}

const empty = { items: [], busy: false, failed: false, ready: false };
export const useWishlist = create<State>(() => ({ ...empty, owner: null }));
let generation = 0;

async function request(token: string, path = '', method = 'GET') {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(getApiBaseUrl() + '/wishlist' + path, {
      method, headers: { Authorization: 'Bearer ' + token }, signal: controller.signal,
    });
    if (!response.ok) throw Error('Wishlist unavailable');
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function loadWishlist(owner: string | null, token?: string) {
  const state = useWishlist.getState();
  if (state.owner === owner && state.busy) return;
  const version = ++generation;
  if (!owner || state.owner !== owner) useWishlist.setState({ ...empty, owner });
  if (!owner || !token) return;
  useWishlist.setState({ busy: true });
  try {
    const items = await request(token);
    if (!Array.isArray(items)) throw Error('Invalid wishlist');
    if (version === generation) useWishlist.setState({ items, ready: true, failed: false });
  } catch {
    if (version === generation) useWishlist.setState({ failed: true });
  } finally {
    if (version === generation) useWishlist.setState({ busy: false });
  }
}

export async function toggleSaved(owner: string, token: string, item: Craft) {
  const state = useWishlist.getState();
  if (!state.ready || owner !== state.owner || state.busy) return;
  const remove = state.items.some(row => row.id === item.id);
  const version = ++generation;
  useWishlist.setState({ busy: true });
  try {
    await request(token, '/' + encodeURIComponent(item.id), remove ? 'DELETE' : 'PUT');
    if (version === generation) useWishlist.setState({
      items: remove ? state.items.filter(row => row.id !== item.id) : [item, ...state.items],
    });
  } finally {
    if (version === generation) useWishlist.setState({ busy: false });
  }
}

export async function updateAlerts(owner: string, token: string, id: string, enabled: boolean) {
  const state = useWishlist.getState();
  if (state.owner !== owner || !state.ready || state.busy) return;
  const version = ++generation;
  useWishlist.setState({ busy: true });
  try {
    await request(token, '/' + encodeURIComponent(id) + '/alerts', enabled ? 'PUT' : 'DELETE');
  } finally {
    if (version === generation) useWishlist.setState({ busy: false });
  }
  if (version === generation) await loadWishlist(owner, token);
}
