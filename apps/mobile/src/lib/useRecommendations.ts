import { useEffect, useState } from 'react';
import { getApiBaseUrl } from './api';
import type { Craft } from '../store/useWishlist';

export type Pick = Craft & { reason: 'wishlist' | 'purchase' | 'recent' | 'related' };
type Result = { key: string; items: Pick[]; failed: boolean };

export function useRecommendations(key: string, token?: string, productId?: string) {
  const [result, setResult] = useState<Result>();
  const [refresh, setRefresh] = useState(0);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!key || (!token && !productId)) {
      setResult(undefined);
      setPending(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    setPending(true);
    const path = productId ? '/similar/' + encodeURIComponent(productId) : '';
    fetch(getApiBaseUrl() + '/recommendations' + path, {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: controller.signal,
    }).then(async res => {
      if (!res.ok) throw Error();
      const items = await res.json();
      if (!Array.isArray(items)) throw Error();
      if (active) setResult({ key, items, failed: false });
    }).catch(() => {
      if (active) setResult({ key, items: [], failed: true });
    }).finally(() => {
      clearTimeout(timer);
      if (active) setPending(false);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, token, productId, refresh]);

  // Never show the previous account's results during a session change.
  const current = result?.key === key ? result : undefined;
  return { items: current?.items ?? [], failed: current?.failed, loading: !!key && !current,
    refreshing: pending, reload: () => setRefresh(n => n + 1) };
}
