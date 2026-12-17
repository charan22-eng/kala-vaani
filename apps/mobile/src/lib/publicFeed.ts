import Storage from '@react-native-async-storage/async-storage';

export async function publicFeed<T>(baseUrl: string): Promise<{ items: T[]; time?: number }> {
  const key = 'public-feed:v1:' + baseUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(baseUrl + '/marketplace/feed', { signal: controller.signal });
    if (!res.ok) throw Error('Feed unavailable');
    const items = await res.json();
    if (!Array.isArray(items)) throw Error('Invalid feed');
    await Storage.setItem(key, JSON.stringify({ items: items.slice(0, 100), time: Date.now() })).catch(() => {});
    return { items };
  } catch {
    const snapshot = JSON.parse(await Storage.getItem(key) || 'null');
    if (!Array.isArray(snapshot?.items) || !Number.isFinite(snapshot.time)) throw Error('No saved feed');
    return snapshot;
  } finally {
    clearTimeout(timer);
  }
}
