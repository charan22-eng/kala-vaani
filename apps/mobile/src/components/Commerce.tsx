import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getApiBaseUrl } from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { useCartStore } from '../store/useCartStore';
import { useT } from '../i18n';
import { Button, Text, Input } from './ui';

export function Campaign({ id, refresh, offer }: { id: string; refresh: () => void; offer?: { code: string; percent: number; ends: string } | null }) {
  const { t } = useT();
  const [open,setOpen] = useState(false);
  const [code,setCode] = useState(offer?.code || '');
  const [percent,setPercent] = useState(String(offer?.percent || 10));
  const [days,setDays] = useState('7');
  const [busy,setBusy] = useState(false);
  async function submit(stop: boolean) {
    setBusy(true);
    try {
      const res = await fetch(getApiBaseUrl() + '/shop/campaign/' + id, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + useAuthStore.getState().session?.access_token, 'Content-Type':'application/json' },
        body: JSON.stringify({ code: stop ? '' : code.trim().toUpperCase(), percent: stop ? 0 : Number(percent), days: stop ? 1 : Number(days) }),
      });
      if (!res.ok) throw Error(String((await res.json()).message));
      setOpen(false);
      refresh();
    } catch (e: any) { Alert.alert(t('common.somethingWrong'), e.message); }
    finally { setBusy(false); }
  }
  return <View className="mt-2" style={{ gap: 6 }}>
    {offer && <Text>{offer.code} · {offer.percent}% · {new Date(offer.ends).toLocaleDateString()}</Text>}
    <Button compact variant="ghost" label={t('ops.campaign')} onPress={() => setOpen(!open)} />
    {open && <>
      <Text>{t('ops.code')}</Text><Input value={code} maxLength={24} onChangeText={setCode} autoCapitalize="characters" />
      <Text>{t('ops.discount')}</Text><Input keyboardType="number-pad" value={percent} onChangeText={setPercent} />
      <Text>{t('ops.days')}</Text><Input keyboardType="number-pad" value={days} onChangeText={setDays} />
      <Button label={t('common.save')} disabled={busy || !code.trim()} onPress={() => submit(false)} />
      {!!offer && <Button label={t('ops.stop')} disabled={busy} variant="secondary" onPress={() => submit(true)} />}
    </>}
  </View>;
}

export function RepeatOrder({ items }: { items: { productId: string; quantity: number }[] }) {
  const { t } = useT();
  const router = useRouter();
  const [busy,setBusy] = useState(false);
  async function repeat() {
    const owner = useAuthStore.getState().user?.id;
    setBusy(true);
    try {
      const products = await Promise.all(items.map(async line => {
        const res = await fetch(getApiBaseUrl() + '/marketplace/' + line.productId);
        if (!res.ok) throw Error();
        return res.json();
      }));
      const cart = useCartStore.getState();
      if (!owner || !cart.ready || cart.owner !== owner || !products.length ||
        products.some((p,i) => !p.pricing?.recommendedPrice || !p.baseStock ||
          p.baseStock < cart.getItemQuantity(p.id) + items[i].quantity)) throw Error();
      products.forEach((p,i) => cart.addToCart({
        id: p.id, title: p.title, thumbnailUrl: p.media.thumbnail, category: p.category,
        price: p.pricing.recommendedPrice, artisanName: p.artisan.name, source: 'repeat',
      },items[i].quantity,p.baseStock));
      router.navigate('/(app)/cart');
    } catch { Alert.alert(t('ops.unavailable')); }
    finally { setBusy(false); }
  }
  return <Button label={t('ops.again')} loading={busy} variant="secondary" onPress={repeat} />;
}
