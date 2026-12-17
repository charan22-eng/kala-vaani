import React, { useEffect, useState } from 'react';
import { Alert, Platform, Switch, View } from 'react-native';
import { useT } from '../i18n';
import { changeAlerts, registered } from '../lib/orderAlerts';
import { useAuthStore } from '../store/useAuthStore';
import { Text } from './ui';

export function OrderAlerts() {
  const { t, language } = useT();
  const session = useAuthStore(state => state.session);
  const [value, setValue] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (session) registered(session.user.id).then(token => setValue(!!token)).catch(() => setValue(false));
  }, [session?.user.id]);
  if (!session || Platform.OS === 'web') return null;
  return (
    <View className="flex-row items-center justify-between bg-white px-5 py-2">
      <Text className="font-semibold text-artisan-slate">{t('shipping.updates')}</Text>
      <Switch value={value} disabled={busy} accessibilityLabel={t('shipping.updates')}
        onValueChange={async enabled => {
          setBusy(true);
          try {
            await changeAlerts(session.user.id, session.access_token, language, enabled);
            setValue(enabled);
          } catch (err) {
            Alert.alert(err instanceof Error && err.message === 'permission'
              ? t('shipping.permission') : t('common.somethingWrong'));
          } finally { setBusy(false); }
        }} />
    </View>
  );
}
