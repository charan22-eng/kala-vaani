import React from 'react';
import { View, Alert } from 'react-native';
import { useAuthStore } from '../store/useAuthStore';
import { Craft, updateAlerts, useWishlist } from '../store/useWishlist';
import { useT } from '../i18n';
import { Button, Text } from './ui';

export function WishlistAlerts({ item }: { item: Craft }) {
  const { t } = useT();
  const session = useAuthStore(state => state.session);
  const { busy, owner } = useWishlist();
  if (!session || owner !== session.user.id) return null;
  const update = (enabled: boolean) => {
    void updateAlerts(owner, session.access_token, item.id, enabled)
      .catch(() => Alert.alert(t('wish.failure')));
  };
  const watching = item.baseline != null;
  return <View className="mx-4 mb-3 rounded-xl bg-artisan-light p-3" style={{ gap: 6 }}>
    {watching && <Text className="font-semibold text-artisan-primary">
      {t(item.priceDropped ? 'growth.drop' : 'growth.watching', { price: item.baseline! })}
    </Text>}
    {item.watchRestock && <Text className="font-semibold text-artisan-primary">
      {t(item.restocked ? 'growth.back' : 'growth.waiting')}
    </Text>}
    {watching && <Button variant="secondary" disabled={busy} label={t('growth.off')} onPress={() => update(false)} />}
    {!!item.price && (!watching || item.priceDropped || item.restocked || (!item.baseStock && !item.watchRestock)) &&
      <Button disabled={busy} label={t(!item.baseStock ? 'growth.both' : watching ? 'growth.reset' : 'growth.watch')}
        onPress={() => update(true)} />}
  </View>;
}
