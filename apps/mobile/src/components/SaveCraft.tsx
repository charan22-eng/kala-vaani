import React from 'react';
import { Alert, TouchableOpacity } from 'react-native';
import { Heart } from 'lucide-react-native';
import { useAuthStore } from '../store/useAuthStore';
import { Craft, loadWishlist, toggleSaved, useWishlist } from '../store/useWishlist';
import { useT } from '../i18n';
import { COLORS } from './ui';

export function SaveCraft({ item }: { item: Craft }) {
  const { t } = useT();
  const session = useAuthStore(s => s.session);
  const { items, owner, ready, busy } = useWishlist();
  const saved = items.some(row => row.id === item.id);
  if (!session || session.user.id !== owner) return null;
  const toggle = async () => {
    try {
      if (!ready) {
        await loadWishlist(owner, session.access_token);
        if (!useWishlist.getState().ready) throw Error();
        return;
      }
      await toggleSaved(owner, session.access_token, item);
    } catch {
      Alert.alert(t('wish.failure'));
    }
  };
  return <TouchableOpacity onPress={toggle} disabled={busy}
    accessibilityRole="button" accessibilityState={{ selected: saved, disabled: busy }}
    accessibilityLabel={t(!ready ? 'common.tryAgain' : saved ? 'wish.remove' : 'wish.save')}
    className="h-12 w-12 items-center justify-center rounded-full border border-artisan-border bg-white">
    <Heart size={23} color={COLORS.primary} fill={saved ? COLORS.primary : 'transparent'} />
  </TouchableOpacity>;
}
