import React, { useState, useCallback, useRef } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Draft, listDrafts, publish, removeDraft } from '../lib/offline';
import { useDraftStore } from '../store/useDraftStore';
import { useT } from '../i18n';
import { Button, Text } from './ui';

export function DraftList({ owner }: { owner: string }) {
  const { t } = useT();
  const router = useRouter();
  const [rows, setRows] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const locked = useRef(false);

  const sync = useCallback(async (discard?: Draft) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      if (discard) await removeDraft(discard);
      const current = await listDrafts(owner);
      setRows(current);
      for (const draft of current) {
        if (draft.state !== 'queued') continue;
        try {
          if (!await publish(draft)) break;
        } catch {
          // Permanent rejections are marked for review by publish.
          break;
        }
      }
      setRows(await listDrafts(owner));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }, [owner]);

  useFocusEffect(useCallback(() => {
    void sync();
    const timer = setInterval(() => void sync(), 60000);
    return () => clearInterval(timer);
  }, [sync]));

  function open(d: Draft) {
    useDraftStore.setState({
      saved: { language: d.language, id: d.id, data: d.data }, imageUris: d.imageUris, imageUri: d.imageUris[0],
      audioUri: d.audioUri, aiGeneratedData: d.aiGeneratedData,
    });
    router.push('/(app)/capture/review');
  }

  return <>
    {failed && <Text>{t('capture.saveFailed')}</Text>}
    {rows.map(d => <View key={d.id} className="mb-4 rounded-2xl bg-white p-4" style={{ gap: 8 }}>
      <Text className="font-bold">{d.data.title || t('local.save')}</Text>
      {d.state === 'review' && <Text>{t('capture.saveFailed')}</Text>}
      {d.state === 'queued' && <Text>{t('local.queued')}</Text>}
      <Button variant="secondary" disabled={busy}
        label={d.state === 'queued' ? t('local.retry') : t('local.open')}
        onPress={() => d.state === 'queued' ? void sync() : open(d)} />
      <Button variant="secondary" disabled={busy} label={t('local.remove')} onPress={() =>
        Alert.alert(t('local.remove'), d.data.title, [
          { text: t('common.no'), style: 'cancel' },
          { text: t('local.remove'), style: 'destructive', onPress: () => void sync(d) },
        ])} />
    </View>)}
  </>;
}
