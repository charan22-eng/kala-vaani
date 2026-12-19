import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, COLORS, Field, Input, ScreenHeader, Text } from '../src/components/ui';
import { useAuthStore } from '../src/store/useAuthStore';
import { getApiBaseUrl } from '../src/lib/api';
import { TranslationKey, useT } from '../src/i18n';

type Review = {
  id: string; fullName: string; businessName?: string; status: string; sampleTitle: string;
  sampleImage?: string; statement: string; reason?: string; submittedAt: string;
};
type Ticket = {
  returnState?: string; prepaid?: boolean; moneyStatus?: string;
  id: string; orderId?: string; subject: string; category: string; status: string; updatedAt: string;
  revision: number; mine: boolean; messages: { body: string; staff: boolean; createdAt: string; revision: number }[];
};
type Craft = { id: string; title: string; artisanName: string; thumbnailUrl?: string; shortDescription: string; price: number };
type Verification = { application?: Review; samples: { id: string; title: string }[] };
type FinanceRow = {
  id: string; artisanId: string; currency: string; totalAmount: string; moneyStatus?: string;
  paymentIssue?: string; shippingStage?: string; trackingNumber?: string;
};
type Tab = 'overview' | 'sellers' | 'tickets' | 'products' | 'finance';

async function api<T>(path: string, body?: object, method = 'POST'): Promise<T> {
  const token = useAuthStore.getState().session?.access_token;
  const response = await fetch(getApiBaseUrl() + path, {
    method: body ? method : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(String(data.message || response.status));
  return data;
}

function Card({ children }: React.PropsWithChildren) {
  return <View className="rounded-2xl border border-artisan-border bg-white p-4" style={{ gap: 10 }}>{children}</View>;
}

export default function Operations() {
  const session = useAuthStore(state => state.session);
  const router = useRouter();
  const { mode, orderId, requestReturn } = useLocalSearchParams<{ requestReturn?: string; mode?: string; orderId?: string }>();
  const admin = mode === 'admin';
  const allowed = !!session && (!admin || session.user.app_metadata.roles?.includes('ADMIN'));
  const { t, language } = useT();
  const l = (key: string) => t(('ops.' + key) as TranslationKey);
  const date = (value: string) => new Date(value).toLocaleString(language + '-IN');
  const [tab, setTab] = useState<Tab>(admin ? 'overview' : 'tickets');
  const [thread, setThread] = useState<Ticket>();
  const [id, setId] = useState('');
  const [create, setCreate] = useState(!!orderId);
  const [category, setCategory] = useState(requestReturn ? 'RETURN' : orderId ? 'ORDER' : 'OTHER');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sample, setSample] = useState('');
  const [reason, setReason] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<Record<string, number>>({});
  const [reviews, setReviews] = useState<Review[]>([]);
  const [verification, setVerification] = useState<Verification>();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [finance, setFinance] = useState<FinanceRow[]>([]);
  const [products, setProducts] = useState<Craft[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, refresh] = React.useReducer(n => n + 1, 0);
  useEffect(() => {
    if (!allowed) return;
    let current = true;
    setLoading(true);
    setError('');
    const load = async () => {
      if (create) return;
      const get = async <T,>(path: string, save: (data: T) => void) => {
        const data = await api<T>(path);
        if (current) save(data);
      };
      if (id) return get<Ticket>('/support/' + id, setThread);
      if (mode === 'verify') return get<Verification>('/verification', setVerification);
      if (tab === 'overview') return get<Record<string, number>>('/admin/stats', setStats);
      if (tab === 'sellers') return get<Review[]>('/admin/verifications', setReviews);
      if (tab === 'finance') {
        const all: FinanceRow[] = [];
        while (current) {
          const cursor = all.length ? '?after=' + all[all.length - 1]!.id : '';
          const page = await api<FinanceRow[]>('/orders/finance' + cursor);
          all.push(...page);
          if (page.length < 100) break;
        }
        if (current) setFinance(all);
        return;
      }
      if (tab === 'products') return get<Craft[]>('/admin/products/pending', setProducts);
      return get<Ticket[]>(admin ? '/admin/support' : '/support', setTickets);
    };
    load().catch(e => { if (current) setError(e.message); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [allowed, mode, admin, tab, id, create, revision, session?.user.id]);

  const save = async (path: string, data: object, method = 'POST') => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await api<{ id?: string }>(path, data, method);
      if (create && result.id) { setCreate(false); setId(result.id); setSubject(''); }
      setBody(''); setReason({}); setSample('');
      refresh();
    } catch (e: any) {
      Alert.alert(t('common.somethingWrong'), e.message);
      refresh();
    } finally { setBusy(false); }
  };
  const confirm = (label: string, description: string, action: () => void) =>
    Alert.alert(label, description, [{ text: t('profile.cancel'), style: 'cancel' }, { text: t('common.yes'), onPress: action }]);
  const exit = () => {
    if (id || create) { setId(''); setCreate(false); setThread(undefined); setBody(''); }
    else if (router.canGoBack()) router.back();
    else router.replace('/(app)/profile');
  };
  const chips = (values: string[], active: string, choose: (v: string) => void) => (
    <View className="flex-row flex-wrap" style={{ gap: 7 }}>
      {values.map(key => <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: key === active }}
        key={key} onPress={() => choose(key)} className="rounded-full px-4 py-3"
        style={{ backgroundColor: key === active ? COLORS.primary : '#fff' }}>
        <Text className="font-bold" style={{ color: key === active ? 'white' : COLORS.ink }}>{l(key)}</Text>
      </TouchableOpacity>)}
    </View>
  );
  const title = (text: string) => <Text className="text-lg font-bold text-artisan-slate">{text}</Text>;
  const empty = <Text className="py-6 text-center text-artisan-muted">{l('empty')}</Text>;
  const matches = (item: { status: string }, value: string) =>
    (filter === 'all' || filter === item.status) && value.toLowerCase().includes(search.trim().toLowerCase());
  const listed = tickets.filter(i => matches(i, [i.subject, i.id, i.orderId].join(' ')));
  const sellers = reviews.filter(i => matches(i, [i.fullName, i.businessName, i.id].join(' ')));
  const app = verification?.application;
  const reply = (action: string) => save('/support/' + id + '/messages', { action, body, revision: thread?.revision });
  const input = <Field label={l('message')} hint={l('privacy')}>
    <Input multiline value={body} onChangeText={setBody} maxLength={2000} style={{ minHeight: 82 }} />
  </Field>;
  function content() {
    if (loading) return <ActivityIndicator size="large" color={COLORS.primary} />;
    if (error) return <Card><Text>{error}</Text><Button label={l('refresh')} onPress={refresh} /></Card>;
    if (mode === 'verify') return <>
      {app && <Card>{title(l(app.status))}<Text>{app.sampleTitle} · {date(app.submittedAt)}</Text>
        <Text>{app.statement}</Text>{!!app.reason && <Text className="text-artisan-error">{app.reason}</Text>}</Card>}
      {(!app || ['REJECTED', 'REVOKED'].includes(app.status)) && <Card>
        {title(l(verification?.samples.length ? 'choose' : 'sample'))}
        {verification?.samples.map(p => <Button key={p.id} compact label={p.title}
          variant={sample === p.id ? 'primary' : 'secondary'} onPress={() => setSample(p.id)} />)}
        {!!verification?.samples.length && <>
          <Field label={l('explain')} hint={l('privacy')}><Input multiline value={body} maxLength={1200} onChangeText={setBody} /></Field>
          <Button label={l('apply')} loading={busy} disabled={!sample || body.trim().length < 20}
            onPress={() => save('/verification', { sampleId: sample, statement: body })} />
        </>}
      </Card>}
    </>;
    if (create) return <Card>
      {title(l('new'))}
      {!!orderId && <Text>{l('ORDER')} #{orderId.slice(0, 8)}</Text>}
      {requestReturn ? title(l('RETURN')) : chips(['ORDER', 'PAYMENT', 'DELIVERY', 'DISPUTE', 'ACCOUNT', 'OTHER'], category, setCategory)}
      {!requestReturn && <Field label={l('subject')}><Input value={subject} maxLength={100} onChangeText={setSubject} /></Field>}{input}
      <Button label={l('send')} loading={busy} disabled={(!requestReturn && subject.trim().length < 3) || body.trim().length < 3}
        onPress={() => requestReturn ? save('/orders/' + orderId + '/return', { body }) : save('/support', { orderId, category, subject, body })} />
    </Card>;
    if (id && thread?.id === id) return <>
      <Card>{title(thread.subject)}<Text>{l(thread.status)} · {l(thread.category)}</Text>
        {!!thread.orderId && <Text selectable>{l('ORDER')} · {thread.orderId}</Text>}</Card>
      {thread.returnState && <Card>
        <Text>{l(thread.returnState)} {thread.moneyStatus}</Text>
        {admin && !thread.mine && (thread.returnState === 'REQUESTED' ? ['APPROVED','DECLINED']
          : thread.returnState === 'APPROVED' ? ['RECEIVED']
          : thread.returnState === 'RECEIVED' && !thread.moneyStatus ? [thread.prepaid ? 'REFUND' : 'COD_REPAID'] : [])
          .map(action => <Button key={action} disabled={busy || !body.trim()} label={l(action)}
            onPress={() => confirm(l(action), body, () => save('/orders/' + thread.orderId + '/return/decision', { action, note: body }))} />)}
      </Card>}
      {thread.messages.map(msg => <View key={msg.revision} className="rounded-xl p-4"
        style={{ backgroundColor: msg.staff ? '#F7E7DC' : 'white' }}>
        <Text className="font-bold text-artisan-primary">{l(msg.staff ? 'staff' : thread.mine ? 'you' : 'customer')}</Text>
        <Text selectable className="my-2 text-base text-artisan-slate">{msg.body}</Text>
        <Text className="text-artisan-muted">{date(msg.createdAt)}</Text>
      </View>)}
      <Card>{input}
        {thread.status === 'RESOLVED'
          ? <Button label={l('reopen')} disabled={!body.trim() || busy} onPress={() => reply('REOPEN')} />
          : <><Button label={l('reply')} loading={busy} disabled={!body.trim()} onPress={() => reply('REPLY')} />
            <Button variant="secondary" label={l('resolve')} disabled={!body.trim() || busy} onPress={() => reply('RESOLVE')} /></>}
      </Card>
    </>;
    if (tab === 'overview') return <>
      <View className="rounded-2xl bg-artisan-primary p-5">
        <Text className="text-base text-white">{l('sales')}</Text>
        <Text className="mt-1 text-3xl font-bold text-white">₹{stats.totalRevenueINR?.toLocaleString('en-IN')}</Text>
      </View>
      <View className="flex-row flex-wrap justify-between" style={{ rowGap: 12 }}>
        {Object.entries({ totalUsers: 'users', totalOrders: 'orders', totalCrafts: 'products', verifiedSellers: 'verified',
          pendingSellers: 'pending', openTickets: 'waiting', pendingReviewCount: 'review' }).map(([key, label]) =>
          <View key={key} className="rounded-2xl border border-artisan-border bg-white p-4" style={{ width: '48%' }}>
            <Text className="text-2xl font-bold text-artisan-slate">{stats[key]}</Text>
            <Text className="text-artisan-muted">{l(label)}</Text>
          </View>)}
      </View>
    </>;
    if (tab === 'finance') return finance.length ? finance.map(row => <Card key={row.id}>
      {title('₹' + Number(row.totalAmount).toLocaleString('en-IN'))}
      <Text className="font-bold text-artisan-primary">{row.paymentIssue || row.moneyStatus ||
        (row.shippingStage === 'RETURNED' ? t('shipping.RETURNED') : l('eligible'))}</Text>
      <Text selectable>{l('ORDER')} · {row.id}</Text>
      <Text selectable>{l('seller')} · {row.artisanId}</Text>
      {!!row.trackingNumber && <Text selectable>{t('shipping.number')} · {row.trackingNumber}</Text>}
    </Card>) : empty;
    if (tab === 'products') return products.length ? products.map(p => <Card key={p.id}>
      {!!p.thumbnailUrl && <Image source={{ uri: p.thumbnailUrl }} style={{ height: 160 }} resizeMode="contain" />}
      {title(p.title)}<Text>{p.artisanName} · ₹{p.price}</Text><Text>{p.shortDescription}</Text>
      <Button disabled={busy} label={l('approve')} onPress={() => confirm(l('approve'), p.title,
        () => save('/admin/products/' + p.id + '/approve', {}, 'PATCH'))} />
    </Card>) : empty;
    const query = <Input placeholder={l('search')} value={search} onChangeText={setSearch} />;
    if (tab === 'sellers') return <>
      {chips(['all','PENDING','APPROVED'], filter, setFilter)}{query}
      {!sellers.length && empty}
      {sellers.map(r => {
        const decide = (status: string, action: string) => confirm(l(action), r.fullName, () => save(
          '/admin/verifications/' + r.id, { status, reason: status === 'APPROVED' ? undefined : reason[r.id] }, 'PATCH'));
        const pending = r.status === 'PENDING';
        return <Card key={r.id}>
          {title(r.fullName)}<Text>{r.businessName || r.sampleTitle} · {l(r.status)}</Text>
          <Text>{date(r.submittedAt)}</Text>
          {!!r.sampleImage && <Image source={{ uri: r.sampleImage }} style={{ height: 160 }} resizeMode="contain" />}
          {title(r.sampleTitle)}<Text>{r.statement}</Text>
          {pending && <Button label={l('approve')} variant="success" disabled={busy} onPress={() => decide('APPROVED','approve')} />}
          <Input value={reason[r.id] ?? ''} maxLength={500} placeholder={l('reason')}
            onChangeText={text => setReason(old => ({ ...old, [r.id]: text }))} />
          <Button label={l(pending ? 'reject' : 'revoke')} variant="danger" disabled={busy || (reason[r.id]?.trim().length ?? 0) < 3}
            onPress={() => pending ? decide('REJECTED','reject') : decide('REVOKED','revoke')} />
        </Card>;
      })}
    </>;
    return <>
      {!admin && <Button label={l('new')} onPress={() => setCreate(true)} />}
      {chips(['all','OPEN','ANSWERED','RESOLVED'], filter, setFilter)}{query}
      {!listed.length && empty}
      {listed.map(ticket => <TouchableOpacity key={ticket.id} onPress={() => setId(ticket.id)}>
        <Card><Text className="font-bold text-artisan-primary">{l(ticket.status)} · {l(ticket.category)}</Text>
          {title(ticket.subject)}<Text>#{ticket.id.slice(0, 8)} · {date(ticket.updatedAt)}</Text></Card>
      </TouchableOpacity>)}
    </>;
  }
  if (!allowed) return <ScreenHeader title={t('common.somethingWrong')} onBack={exit} />;
  return <View className="flex-1 bg-artisan-canvas">
    <ScreenHeader title={l(admin ? 'admin' : mode === 'verify' ? 'verify' : 'help')} onBack={exit}
      right={<TouchableOpacity onPress={refresh}><Text className="font-bold text-artisan-primary">{l('refresh')}</Text></TouchableOpacity>} />
    <ScrollView keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
      contentContainerStyle={{ padding: 16, paddingBottom: 100, gap: 14, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      {admin && !id && chips(['overview','sellers','tickets','products','finance'], tab, key => {
        setFilter('all'); setSearch(''); setTab(key as Tab);
      })}
      {content()}
    </ScrollView>
  </View>;
}
