import React from 'react';
import { Share, View } from 'react-native';
import type { ProductCatalogData } from '../store/useDraftStore';
import { estimate } from '../lib/estimate';
import { useT } from '../i18n';
import { Button, Input, Text } from './ui';

export function ListingTools({ ai, title, description, apply, caption, setCaption, values, setValues }: {
  caption: string; setCaption: (v: string) => void; values: string[]; setValues: (v: string[]) => void;
  ai: ProductCatalogData | null; title: string; description: string; apply: (p: string) => void;
}) {
  const { t } = useT();
  const price = estimate(values.slice(0, 3), values[3]);
  const message = caption.trim() || [title, description].join('\n').trim();
  return <View className="rounded-2xl bg-white p-4" style={{ gap: 10 }}>
    <Text className="font-bold">{t('local.check')}</Text>
    {ai?.questions?.map(q => <Text key={q}>{q}</Text>)}
    <Input multiline value={caption} placeholder={message} onChangeText={setCaption} />
    <Button variant="secondary" label={t('local.share')} disabled={!message}
      onPress={() => void Share.share({ message }).catch(() => {})} />
    <Text className="font-bold">{t('local.cost')}</Text>
    {(['local.material', 'local.work', 'local.other', 'local.markup'] as const).map((label, i) =>
      <View key={label}>
        <Text>{t(label)}</Text>
        <Input value={values[i]} keyboardType="decimal-pad"
          onChangeText={v => setValues(values.map((x, j) => i === j ? v : x))} />
      </View>)}
    <Button variant="secondary" label={t('local.apply') + ' ₹' + (price ?? '—')}
      disabled={!price} onPress={() => price && apply(price)} />
  </View>;
}
