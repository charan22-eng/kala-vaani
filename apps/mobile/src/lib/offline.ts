import * as Files from 'expo-file-system';
import Storage from '@react-native-async-storage/async-storage';
import { getApiBaseUrl } from './api';
import { useAuthStore } from '../store/useAuthStore';
import type { ProductCatalogData, ReviewFormData } from '../store/useDraftStore';

export interface Draft {
  id: string;
  owner: string;
  language?: string;
  data: ReviewFormData;
  imageUris: string[];
  audioUri: string | null;
  aiGeneratedData: ProductCatalogData | null;
  state: 'saved' | 'queued' | 'review';
}

export const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2).padEnd(12, '0');
const prefix = (owner: string) => 'draft:v1:' + owner + ':';
const key = (d: Draft) => prefix(d.owner) + d.id;
const directory = (d: Draft) => Files.documentDirectory + 'listing-' + d.owner + '-' + d.id + '/';

function sessionFor(d: Draft) {
  const { session, role } = useAuthStore.getState();
  if (!session?.access_token || session.user.id !== d.owner || role !== 'ARTISAN')
    throw Error('Authentication required');
  return session;
}

export async function listDrafts(owner: string): Promise<Draft[]> {
  const keys = (await Storage.getAllKeys()).filter(k => k.startsWith(prefix(owner)));
  const items: Draft[] = [];
  for (const [k, value] of await Storage.multiGet(keys)) {
    if (!value) continue;
    const d: Draft = JSON.parse(value);
    if (d.owner === owner && /^[a-z0-9-]{16,80}$/.test(d.id) && key(d) === k) items.push(d);
  }
  return items;
}

export async function removeDraft(d: Draft) {
  sessionFor(d);
  await Storage.removeItem(key(d));
  await Files.deleteAsync(directory(d), { idempotent: true }).catch(() => {});
}

export async function saveDraft(d: Draft): Promise<Draft> {
  sessionFor(d);
  if (!Files.documentDirectory || !d.imageUris.length) throw Error('Product photo is missing.');
  const dir = directory(d);
  await Files.makeDirectoryAsync(dir, { intermediates: true });
  const copy = async (from: string) => {
    if (from.startsWith(dir)) return from;
    const to = dir + newId() + (from.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? '');
    await Files.copyAsync({ from, to });
    return to;
  };
  const saved = {
    ...d, imageUris: await Promise.all(d.imageUris.map(copy)),
    audioUri: d.audioUri ? await copy(d.audioUri) : null,
  };
  sessionFor(d);
  await Storage.setItem(key(d), JSON.stringify(saved));
  return saved;
}

export async function publish(d: Draft): Promise<string | null> {
    const accessToken = sessionFor(d).access_token;
    const { imageUris, audioUri, data } = d;
    for (const uri of [...imageUris, ...(audioUri ? [audioUri] : [])]) {
      if (!(await Files.getInfoAsync(uri)).exists) {
        await Storage.setItem(key(d), JSON.stringify({ ...d, state: 'review' }));
        throw Error('Missing draft media');
      }
    }
    const formData = new FormData();
    // Every photo goes under "image"; the first one is the main photo
    imageUris.forEach((uri, index) => {
      const imageFilename = uri.split('/').pop() || `craft_photo_${index + 1}.jpg`;
      const imageExt = imageFilename.split('.').pop()?.toLowerCase() || 'jpg';
      const imageMime = imageExt === 'webp' ? 'image/webp' : imageExt === 'png' ? 'image/png' : 'image/jpeg';
      formData.append('image', {
        uri,
        name: imageFilename,
        type: imageMime,
      } as any);
    });

    if (audioUri) {
      const audioFilename = audioUri.split('/').pop() || 'craft_voice.m4a';
      const audioExt = audioFilename.split('.').pop()?.toLowerCase() || 'm4a';
      const audioMime =
        audioExt === 'mp3' ? 'audio/mp3' : audioExt === 'wav' ? 'audio/wav' : 'audio/mp4';
      formData.append('audio', {
        uri: audioUri,
        name: audioFilename,
        type: audioMime,
      } as any);
    }

    const catalogPayload = {
      language: d.language,
      clientDraftId: d.id,
      title: data.title.trim(),
      category: data.category.trim(),
      craftType: data.craftType.trim(),
      shortDescription: data.shortDescription.trim(),
      materials: data.materials.split(',').map((m) => m.trim()).filter(Boolean),
      suggestedPriceRange: data.suggestedPriceRange.trim(),
      maxOrderLimit: Number(data.maxOrderLimit),
      availableStock: Number(data.availableStock),
    };
    formData.append('payload', JSON.stringify(catalogPayload));

    const publishEndpoint = `${getApiBaseUrl()}/catalog/smart-publish`;

    sessionFor(d);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(publishEndpoint, {
        method: 'POST', headers: { Authorization: 'Bearer ' + accessToken },
        body: formData, signal: controller.signal,
      }).catch(() => null);
      if (!response || response.status >= 500 || [408, 429].includes(response.status)) return null;
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        await Storage.setItem(key(d), JSON.stringify({ ...d, state: 'review' }));
        throw Error(result.message || 'Failed to publish craft');
      }
      const id = result?.id || result?.product?.id;
      if (typeof id !== 'string') return null;
      await removeDraft(d);
      return id;
    } finally {
      clearTimeout(timer);
    }
}
