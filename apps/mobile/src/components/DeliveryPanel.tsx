import React, { useState } from 'react';
import { Alert, Linking, View, TouchableOpacity } from 'react-native';
import { Truck } from 'lucide-react-native';
import { useT, TranslationKey } from '../i18n';
import { useAuthStore } from '../store/useAuthStore';
import { getApiBaseUrl } from '../lib/api';
import { Button, Field, Input, Text } from './ui';

export interface Shipment {
  carrier?: string;
  trackingNumber?: string;
  estimatedDelivery?: string;
  stage?: string;
  history: { stage: string; createdAt: string }[];
}

export function DeliveryPanel({ order, buyer = false, reload }: {
  order: { id: string; status: string; shipment?: Shipment; moneyAction?: string };
  buyer?: boolean;
  reload: () => Promise<void>;
}) {
  const { t, language } = useT();
  const [carrier, setCarrier] = useState('');
  const [number, setNumber] = useState('');
  const [eta, setEta] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const shipment = order.shipment;
  const dispatch = !buyer && order.status === 'CONFIRMED' && !order.moneyAction;
  const confirm = buyer && order.status === 'SHIPPED' && !order.moneyAction && shipment?.stage !== 'RETURNED';
  const update = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const token = useAuthStore.getState().session?.access_token;
      const response = await fetch(getApiBaseUrl() + '/orders/' + order.id + '/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(buyer ? { status: 'DELIVERED' } : {
          status: 'SHIPPED', carrier: carrier.trim(), trackingNumber: number.trim(),
          estimatedDelivery: eta.trim() || undefined,
        }),
      });
      if (!response.ok) Alert.alert(t('shipping.failed'));
      await reload();
    } catch {
      Alert.alert(t('common.noConnection'), t('common.checkInternet'));
    } finally { setBusy(false); }
  };
  const label = (stage: string) => t(('shipping.' + stage) as TranslationKey);
  if (!dispatch && !confirm && !shipment?.history?.length && !shipment?.trackingNumber) return null;
  return (
    <View className="mt-3 rounded-xl bg-stone-50 p-3" style={{ gap: 8 }}>
      {dispatch && (
        <>
          <Field label={t('shipping.courier')}>
            <Input value={carrier} onChangeText={setCarrier} maxLength={50} placeholder="Shiprocket" />
          </Field>
          <Field label={t('shipping.number')}>
            <Input value={number} onChangeText={setNumber} autoCapitalize="characters" maxLength={50} />
          </Field>
          <Field label={t('shipping.eta')} hint={t('shipping.optional')}>
            <Input value={eta} onChangeText={setEta} placeholder="YYYY-MM-DD" maxLength={10} />
          </Field>
          <Button label={t('orders.markSent')} icon={Truck} loading={busy}
            disabled={!carrier.trim() || !number.trim()} onPress={update} />
        </>
      )}
      {shipment?.trackingNumber && (
        <>
          <Text className="font-bold text-artisan-slate">{label(shipment.stage ?? 'SHIPPED')}</Text>
          <Text selectable>{shipment.carrier} · {shipment.trackingNumber}</Text>
          {!!shipment.estimatedDelivery && order.status === 'SHIPPED' && shipment.stage !== 'RETURNED' &&
            <Text>{t('shipping.eta')} · {shipment.estimatedDelivery}</Text>}
          {shipment.carrier === 'SHIPROCKET' && (
            <Button variant="secondary" compact label={t('shipping.track')}
              onPress={() => Linking.openURL('https://www.shiprocket.in/features/track-your-orders/')
                .catch(() => Alert.alert(t('common.noConnection')))} />
          )}
        </>
      )}
      {!!shipment?.history?.length && (
        <TouchableOpacity onPress={() => setExpanded(!expanded)} accessibilityRole="button">
          <Text className="font-bold text-artisan-primary">{t('shipping.history')} {expanded ? '−' : '+'}</Text>
          {expanded && shipment.history.map(event => (
            <Text key={event.stage} className="mt-2 text-artisan-slate">
              {label(event.stage)} · {new Date(event.createdAt).toLocaleString(language + '-IN')}
            </Text>
          ))}
        </TouchableOpacity>
      )}
      {confirm && <Button variant="success" label={t('shipping.received')} loading={busy}
        onPress={() => Alert.alert(t('shipping.check'), '#' + order.id.slice(0, 8), [
          { text: t('profile.cancel'), style: 'cancel' }, { text: t('common.yes'), onPress: update },
        ])} />}
    </View>
  );
}
