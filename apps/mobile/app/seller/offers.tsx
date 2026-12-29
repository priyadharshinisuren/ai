import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api } from '../../src/lib/api';
import { offerLabel } from '../../src/lib/avatarQa';
import { colors, radius } from '../../src/theme';
import { formatINR, type Offer } from '../../src/types';

// Seller offers: list my codes, create (percent/flat, min order, expiry
// in days), delete. Real mode: GET /offers/mine, POST /offers,
// DELETE /offers/:id; mock mode mutates the demo offer list (codes then
// work in cart/live banner immediately).
export default function SellerOffers() {
  const [items, setItems] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [value, setValue] = useState('10');
  const [minOrder, setMinOrder] = useState('499');
  const [expiryDays, setExpiryDays] = useState('7');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.getMyOffers());
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not load offers. Sign in as a seller.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const create = async () => {
    setNotice(null);
    const cleanCode = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) return setNotice('Enter a code, e.g. LIVE10.');
    const numericValue = parseFloat(value) || 0;
    if (numericValue <= 0) return setNotice('Enter a discount value.');
    if (kind === 'PERCENT' && numericValue > 90)
      return setNotice('Percent off must be 90 or less.');
    setSaving(true);
    try {
      await api.createOffer({
        code: cleanCode,
        title: title.trim() || `${cleanCode} offer`,
        kind,
        // PERCENT is whole percent; FLAT is paise.
        value: kind === 'PERCENT' ? Math.round(numericValue) : Math.round(numericValue * 100),
        minOrderPaise: Math.round((parseFloat(minOrder) || 0) * 100),
        endsAt: new Date(
          Date.now() + Math.max(1, parseInt(expiryDays, 10) || 7) * 86400000,
        ).toISOString(),
      });
      setNotice(`Offer ${cleanCode} is live 🎁`);
      setCode('');
      setTitle('');
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not create offer.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (offer: Offer) => {
    try {
      await api.deleteOffer(offer.id);
      setNotice(`Deleted ${offer.code}`);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Delete failed.');
    }
  };

  const form = (
    <View>
      <Text style={styles.title}>Offers</Text>
      <Text style={styles.subtitle}>
        Codes shoppers apply in cart and see in your live room.
      </Text>
      {notice ? (
        <Pressable style={styles.notice} onPress={() => setNotice(null)}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Pressable>
      ) : null}
      <View style={styles.formCard}>
        <Text style={styles.formTitle}>Create offer</Text>
        <View style={styles.kindRow}>
          {(
            [
              { id: 'PERCENT', label: '% Percent off' },
              { id: 'FLAT', label: '₹ Flat off' },
            ] as const
          ).map((k) => (
            <Pressable
              key={k.id}
              style={[styles.kindBtn, kind === k.id && styles.kindBtnActive]}
              onPress={() => setKind(k.id)}
            >
              <Text style={[styles.kindText, kind === k.id && styles.kindTextActive]}>
                {k.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.input}
          placeholder="Code (e.g. LIVE10)"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="characters"
          autoCorrect={false}
          value={code}
          onChangeText={setCode}
        />
        <TextInput
          style={styles.input}
          placeholder="Title (e.g. 10% off live-show picks)"
          placeholderTextColor={colors.textFaint}
          value={title}
          onChangeText={setTitle}
        />
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{kind === 'PERCENT' ? 'Percent %' : 'Amount ₹'}</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              value={value}
              onChangeText={setValue}
              placeholder={kind === 'PERCENT' ? '10' : '200'}
              placeholderTextColor={colors.textFaint}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Min order ₹</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              value={minOrder}
              onChangeText={setMinOrder}
              placeholder="499"
              placeholderTextColor={colors.textFaint}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Expires (days)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={expiryDays}
              onChangeText={setExpiryDays}
              placeholder="7"
              placeholderTextColor={colors.textFaint}
            />
          </View>
        </View>
        <Pressable
          style={[styles.createBtn, saving && styles.btnDisabled]}
          onPress={create}
          disabled={saving}
        >
          <Text style={styles.createBtnText}>
            {saving ? 'Creating…' : 'Create offer'}
          </Text>
        </Pressable>
      </View>
      <Text style={styles.section}>My offers</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      data={items}
      keyExtractor={(o) => o.id}
      ListHeaderComponent={form}
      contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={colors.primary} />
      }
      ListEmptyComponent={
        <Text style={styles.muted}>
          {error ?? 'No offers yet — create your first code above.'}
        </Text>
      }
      renderItem={({ item: o }) => {
        const expired = Date.parse(o.endsAt) <= Date.now();
        return (
          <View style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.code}>{o.code}</Text>
              <Text style={styles.meta}>{offerLabel(o)}</Text>
              <Text style={styles.meta}>
                {expired
                  ? 'Expired'
                  : `Ends ${new Date(o.endsAt).toLocaleDateString('en-IN', {
                      day: 'numeric', month: 'short',
                    })}`}
                {o.minOrderPaise > 0
                  ? ` · min ${formatINR(o.minOrderPaise)}`
                  : ''}
                {o.usedCount != null ? ` · used ${o.usedCount}×` : ''}
              </Text>
            </View>
            <Pressable style={styles.deleteBtn} onPress={() => void remove(o)}>
              <Text style={styles.deleteText}>Delete</Text>
            </Pressable>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stateWrap: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.textMuted, marginTop: 4, marginBottom: 14 },
  notice: {
    backgroundColor: colors.primarySoft, borderRadius: radius.md,
    padding: 12, marginBottom: 12,
  },
  noticeText: { color: colors.primaryDark, fontWeight: '600', fontSize: 13 },
  formCard: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    padding: 16, marginBottom: 20, gap: 10,
  },
  formTitle: { color: colors.text, fontWeight: '800', fontSize: 16 },
  kindRow: { flexDirection: 'row', gap: 8 },
  kindBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 10,
    borderRadius: radius.pill, backgroundColor: colors.surfaceMuted,
  },
  kindBtnActive: { backgroundColor: colors.primary },
  kindText: { color: colors.textMuted, fontWeight: '700' },
  kindTextActive: { color: '#fff' },
  label: { color: colors.text, fontWeight: '700', fontSize: 12, marginBottom: 6 },
  input: {
    backgroundColor: colors.surfaceMuted, borderRadius: radius.md,
    paddingHorizontal: 14, paddingVertical: 12, color: colors.text,
  },
  row: { flexDirection: 'row', gap: 12 },
  createBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingVertical: 14, alignItems: 'center',
  },
  createBtnText: { color: '#fff', fontWeight: '800' },
  btnDisabled: { opacity: 0.5 },
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 10 },
  muted: { color: colors.textMuted, textAlign: 'center', padding: 16 },
  card: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    padding: 14, marginBottom: 10,
  },
  code: { color: colors.primary, fontWeight: '800', fontSize: 16 },
  meta: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  deleteBtn: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  deleteText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
});
