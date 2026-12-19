import { getApiBaseUrl } from './api';

export function countTraffic(productId: string, kind: 'views' | 'adds', recommended = false) {
  void fetch(getApiBaseUrl() + '/shop/event', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId, kind, source: recommended ? 'recommendation' : 'app' }),
  }).catch(() => {});
}
