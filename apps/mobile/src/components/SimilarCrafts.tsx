import React from 'react';
import { View, TouchableOpacity, Image, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useT } from '../i18n';
import { useRecommendations } from '../lib/useRecommendations';
import { SaveCraft } from './SaveCraft';
import { Text, SectionTitle } from './ui';

export function SimilarCrafts({ id }: { id: string }) {
  const { t } = useT();
  const router = useRouter();
  const { items } = useRecommendations(id, undefined, id);
  if (!items.length) return null;
  return <View className="mt-3 bg-white p-4">
    <SectionTitle title={t('pick.similar')} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
      {items.map(item => {
        const uri = item.thumbnailUrl || item.marketingUrl;
        return <View key={item.id} className="w-44 overflow-hidden rounded-2xl border border-artisan-border">
          <TouchableOpacity accessibilityRole="button"
            onPress={() => router.push(`/(app)/buyer/product/${item.id}?source=recommendation` as any)}>
            <View className="h-36 bg-artisan-light">
              {!!uri && <Image source={{ uri }} className="h-full w-full" resizeMode="cover" />}
            </View>
            <View className="p-3">
              <Text className="font-bold text-artisan-slate" numberOfLines={2}>{item.title}</Text>
              <Text className="text-sm text-artisan-muted" numberOfLines={1}>{item.artisanName}</Text>
              <Text className="font-bold text-artisan-success">₹{item.price}</Text>
            </View>
          </TouchableOpacity>
          <View className="absolute right-2 top-2"><SaveCraft item={item} /></View>
        </View>;
      })}
    </ScrollView>
  </View>;
}
