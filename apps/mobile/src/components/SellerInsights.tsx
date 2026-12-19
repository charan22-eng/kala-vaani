import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useT } from '../i18n';
import { Text, Button } from './ui';

interface Item { id: string; title: string; sold: number; saves: number; stock: number; restock: number }
export interface Insights {
  conversion?: {source:string; views:number; adds:number; orders:number; delivered:number}[];
  bestsellers?: Item[];
  mostSaved?: Item[];
  replenish?: Item[];
}

export function SellerInsights({ data }: { data: Insights }) {
  const { t } = useT();
  const router = useRouter();
  const sections = [
    ['growth.stock', data.replenish], ['growth.best', data.bestsellers], ['growth.saved', data.mostSaved],
  ] as const;
  if (!data.conversion?.length && !sections.some(([, rows]) => rows?.length)) return null;
  return <View className="mb-5 rounded-2xl border border-artisan-border bg-white p-4">
    {!!data.conversion?.length && <View className="mb-4">
      <Text className="font-bold">{t('ops.traffic')}</Text>
      <Text>{t('ops.metrics')}</Text>
      {data.conversion.map(row => <Text key={row.source}>{row.source} · {row.views} / {row.adds} / {row.orders} / {row.delivered}</Text>)}
    </View>}
    {sections.map(([key, rows]) => rows?.length ? <View key={key} className="mb-4">
      <Text className="text-lg font-bold text-artisan-slate">{t(key)}</Text>
      {rows.map(item => <View key={item.id} className="mt-2 border-t border-artisan-border pt-2">
        <Text className="font-semibold text-artisan-slate">{item.title}</Text>
        <Text className="text-sm text-artisan-muted">{t('growth.stats', { sold: item.sold, saved: item.saves, stock: item.stock })}</Text>
        {key === 'growth.stock' && <Text className="font-semibold text-artisan-primary">
          {item.restock ? t('growth.add', { n: item.restock }) : t('growth.out')}
        </Text>}
      </View>)}
    </View> : null)}
    <Text className="mb-3 text-sm text-artisan-muted">{t('growth.basis')}</Text>
    <Button label={t('growth.manage')} variant="secondary" onPress={() => router.navigate('/(app)/catalog')} />
  </View>;
}
