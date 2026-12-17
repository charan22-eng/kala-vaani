import React, { useState, useEffect } from 'react';
import {
  View,
  ScrollView,
  Image,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import {
  Layers,
  IndianRupee,
  Palette,
  Package,
  Save,
  Pencil,
} from 'lucide-react-native';

import { useDraftStore } from '../../../src/store/useDraftStore';
import { useAuthStore } from '../../../src/store/useAuthStore';
import { newId, publish, saveDraft } from '../../../src/lib/offline';
import type { ReviewFormData } from '../../../src/store/useDraftStore';
import { ListingTools } from '../../../src/components/ListingTools';
import { useT, type TranslateFn } from '../../../src/i18n';
import {
  Text,
  Input,
  IconInput,
  Button,
  Field,
  ScreenHeader,
  StepBar,
  COLORS,
} from '../../../src/components/ui';

export default function ReviewScreen() {
  const router = useRouter();
  const { t, language } = useT();
  const insets = useSafeAreaInsets();
  const { role, isLoading } = useAuthStore();

  // Role Protection Guard
  useEffect(() => {
    if (!isLoading && role && (role === 'BUYER' || role === 'B2B_BUYER')) {
      router.replace('/(app)/buyer/feed');
    }
  }, [role, isLoading, router]);

  const { saved, imageUri, imageUris, audioUri, aiGeneratedData, resetDraft } = useDraftStore();
  const [loadingState, setLoadingState] = useState<'idle' | 'publishing'>('idle');

  const { control, handleSubmit, getValues, setValue, watch } = useForm<ReviewFormData>({
    defaultValues: saved?.data ?? {
      costs: ['', '', '', '20'],
      caption: [aiGeneratedData?.caption, aiGeneratedData?.tags?.map(tag =>
        '#' + tag.replace(/[\s#]/g, '')).join(' ')].filter(Boolean).join('\n'),
      title: aiGeneratedData?.title || '',
      category: aiGeneratedData?.category || '',
      craftType: aiGeneratedData?.craftType || '',
      shortDescription:
        aiGeneratedData?.shortDescription ||
        '',
      materials:
        aiGeneratedData?.materials?.join(', ') || '',
      suggestedPriceRange: aiGeneratedData?.suggestedPriceRange || '',
      maxOrderLimit: '10',
      availableStock: '1',
    },
  });

  const [id] = useState(() => saved?.id ?? newId());
  const owner = useAuthStore(state => state.user?.id);
  const submit = async (data: ReviewFormData, queue: boolean) => {
    if (!owner || busy) return;
    try {
      setLoadingState('publishing');
      if (queue && (!data.title.trim() || !data.category.trim() || !data.suggestedPriceRange.trim()
        || !/^\d+$/.test(data.availableStock) || !/^[1-9]\d*$/.test(data.maxOrderLimit))) {
        Alert.alert(t('capture.saveFailed'), [t('capture.category'), t('capture.unitPrice'), t('catalog.stock'), t('capture.maxPerOrder')].join(' · '));
        return;
      }
      const draft = await saveDraft({ id, owner, language: saved?.language ?? aiGeneratedData?.language ?? language, imageUris, audioUri, aiGeneratedData, data,
        state: queue ? 'queued' : 'saved' });
      if (useAuthStore.getState().user?.id !== owner) return;
      useDraftStore.setState({ imageUris: draft.imageUris, imageUri: draft.imageUris[0], audioUri: draft.audioUri });
      const productId = queue ? await publish(draft) : null;
      if (useAuthStore.getState().user?.id !== owner) return;
      resetDraft();
      if (queue && !productId) Alert.alert(t('local.queued'));
      router.replace(productId ? `/(app)/product/${productId}` as any : '/(app)/dashboard');
    } catch (err: any) {
      Alert.alert(t('capture.saveFailed'), friendlyError(err.message, t));
    } finally {
      setLoadingState('idle');
    }
  };

  const busy = loadingState !== 'idle';

  return (
    <View className="flex-1 bg-artisan-canvas">
      <ScreenHeader
        title={t('capture.checkSave')}
        onBack={() => router.back()}
        backDisabled={busy}
      />
      <StepBar step={3} labels={[t('capture.stepPhoto'), t('capture.stepVoice'), t('capture.stepCheck')]} />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Photo + hint */}
        <View className="mb-5 flex-row items-center rounded-2xl border border-artisan-border bg-white p-3">
          {imageUri ? (
            <View>
              <Image
                source={{ uri: imageUri }}
                className="h-24 w-24 rounded-xl"
                resizeMode="cover"
              />
              {imageUris.length > 1 ? (
                <View
                  className="absolute bottom-1 right-1 rounded-full px-2 py-0.5"
                  style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}
                >
                  <Text className="text-sm font-bold" style={{ color: '#FFFFFF' }}>
                    +{imageUris.length - 1}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <View className="h-24 w-24 items-center justify-center rounded-xl bg-stone-100">
              <Palette color={COLORS.muted} size={32} />
            </View>
          )}
          <View className="ml-3 flex-1">
            <View className="flex-row items-center">
              <Pencil color={COLORS.primary} size={18} />
              <Text className="ml-1.5 text-lg font-bold text-artisan-slate">{t('capture.editIfWrong')}</Text>
            </View>
          </View>
        </View>

        <Controller
          control={control}
          name="title"
          render={({ field: { onChange, onBlur, value } }) => (
            <Field label={t('capture.name')}>
              <Input
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                                className="font-bold"
              />
            </Field>
          )}
        />

        <Controller
          control={control}
          name="suggestedPriceRange"
          render={({ field: { onChange, onBlur, value } }) => (
            <Field label={t('capture.unitPrice')}>
              <IconInput
                icon={IndianRupee}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="₹500 - ₹800"
                style={{ borderColor: '#86EFAC', backgroundColor: '#F0FDF4', fontSize: 20 }}
              />
            </Field>
          )}
        />

        <Controller
          control={control}
          name="shortDescription"
          render={({ field: { onChange, onBlur, value } }) => (
            <Field label={t('capture.description')}>
              <Input
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                multiline
                numberOfLines={4}
              />
            </Field>
          )}
        />

        <Controller
          control={control}
          name="materials"
          render={({ field: { onChange, onBlur, value } }) => (
            <Field label={t('capture.madeOf')} hint={t('capture.madeOfHint')}>
              <Input value={value} onChangeText={onChange} onBlur={onBlur} />
            </Field>
          )}
        />

        <Controller
          control={control}
          name="craftType"
          render={({ field: { onChange, onBlur, value } }) => (
            <Field label={t('capture.craft')}>
              <IconInput icon={Palette} value={value} onChangeText={onChange} onBlur={onBlur} />
            </Field>
          )}
        />

        <Controller
          control={control}
          name="category"
          render={({ field: { onChange, onBlur, value } }) => (
            <Field label={t('capture.category')}>
              <IconInput icon={Layers} value={value} onChangeText={onChange} onBlur={onBlur} />
            </Field>
          )}
        />

        <Controller
          control={control}
          name="maxOrderLimit"
          render={({ field: { onChange, onBlur, value } }) => (
            <Field label={t('capture.maxPerOrder')}>
              <IconInput
                icon={Package}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                keyboardType="number-pad"
                placeholder="10"
              />
            </Field>
          )}
        />

        <Controller control={control} name="availableStock"
          render={({ field: { onChange, value } }) => (
            <Field label={t('catalog.stock')}>
              <IconInput icon={Package} value={value} onChangeText={onChange} keyboardType="number-pad" />
            </Field>
          )}
        />

        <ListingTools ai={aiGeneratedData} title={watch('title')} description={watch('shortDescription')}
          caption={watch('caption')} setCaption={value => setValue('caption', value)}
          values={watch('costs')} setValues={value => setValue('costs', value)}
          apply={price => setValue('suggestedPriceRange', price, { shouldValidate: true })} />
        <View className="mt-2 border-t border-artisan-border pt-5" style={{ gap: 12 }}>
          <Button
            label={t('local.save')} variant="secondary" disabled={busy} onPress={() => submit(getValues(), false)} />
          <Button label={t('local.publish')}
            icon={Save}
            loading={loadingState === 'publishing'}
            disabled={busy}
            onPress={handleSubmit(data => submit(data, true))}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function friendlyError(message: string | undefined, t: TranslateFn): string {
  const m = (message || '').toLowerCase();
  if (m.includes('network') || m.includes('fetch') || m.includes('connect')) {
    return t('common.noInternet');
  }
  if (m.includes('authentication') || m.includes('unauthorized') || m.includes('jwt')) {
    return t('common.loginAgain');
  }
  if (m.includes('photo') || m.includes('image')) {
    return t('capture.photoMissing');
  }
  return t('common.somethingWrong');
}
