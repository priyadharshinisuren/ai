import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useCart } from '../store/cart';
import { colors, radius } from '../theme';
import type { Product, ProductFilters, ProductSort } from '../types';
import { ProductRow } from './ProductRow';

// Shop tab (screenshot style): search, Type/Brand/Price filter chips with
// a picker modal, product rows with ADD. Data: GET /products (+filters),
// mock layer mirrors it.
const PAGE_SIZE = 20;
const PRICE_RANGES: {
  label: string;
  min?: number;
  max?: number;
}[] = [
  { label: 'All prices' },
  { label: 'Under ₹999', max: 99900 },
  { label: '₹999 – ₹2,999', min: 99900, max: 299900 },
  { label: '₹3,000+', min: 300000 },
];

type FilterKind = 'type' | 'brand' | 'price';

export function ShopList({
  initialQuery = '',
  searchVisible = false,
}: {
  initialQuery?: string;
  searchVisible?: boolean;
}) {
  const router = useRouter();
  const add = useCart((s) => s.add);
  const apiUrl = useSettings((s) => s.apiUrl);
  const [query, setQuery] = useState(initialQuery);
  const [type, setType] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | null>(null);
  const [priceIdx, setPriceIdx] = useState(0);
  const [sort] = useState<ProductSort>('popular');
  const [filters, setFilters] = useState<ProductFilters>({
    types: [], brands: [], categories: [],
  });
  const [picker, setPicker] = useState<FilterKind | null>(null);
  const [items, setItems] = useState<Product[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    api.getProductFilters().then(setFilters).catch(() => undefined);
  }, [apiUrl]);

  const load = useCallback(
    async (nextPage: number, isRefresh = false) => {
      const mySeq = ++seq.current;
      if (isRefresh) setRefreshing(true);
      else if (nextPage === 1) setLoading(true);
      setError(null);
      try {
        const range = PRICE_RANGES[priceIdx];
        const result = await api.getProducts({
          q: query.trim() || undefined,
          type: type ?? undefined,
          brand: brand ?? undefined,
          minPricePaise: range.min,
          maxPricePaise: range.max,
          sort,
          page: nextPage,
          limit: PAGE_SIZE,
        });
        if (mySeq !== seq.current) return;
        setItems((prev) =>
          nextPage === 1
            ? result.items
            : [...prev, ...result.items.filter((p) => !prev.some((e) => e.id === p.id))],
        );
        setPage(result.page);
        setHasMore(result.hasMore);
      } catch (e) {
        if (mySeq === seq.current)
          setError(e instanceof Error ? e.message : 'Could not load products.');
      } finally {
        if (mySeq === seq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [apiUrl, query, type, brand, priceIdx, sort],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(1), 250);
    return () => clearTimeout(t);
  }, [load]);

  const chip = (kind: FilterKind, label: string, active: boolean) => (
    <Pressable
      key={kind}
      style={[styles.filterChip, active && styles.filterChipActive]}
      onPress={() => setPicker(kind)}
    >
      <Text style={[styles.filterText, active && styles.filterTextActive]}>
        {label}
      </Text>
      <Ionicons
        name="caret-down"
        size={14}
        color={active ? colors.primary : colors.textMuted}
      />
    </Pressable>
  );

  const pickerOptions: { label: string; selected: boolean; onPick: () => void }[] =
    picker === 'type'
      ? [
          { label: 'All types', selected: !type, onPick: () => setType(null) },
          ...filters.types.map((t) => ({
            label: t, selected: type === t, onPick: () => setType(t),
          })),
        ]
      : picker === 'brand'
        ? [
            { label: 'All brands', selected: !brand, onPick: () => setBrand(null) },
            ...filters.brands.map((b) => ({
              label: b, selected: brand === b, onPick: () => setBrand(b),
            })),
          ]
        : PRICE_RANGES.map((r, i) => ({
            label: r.label, selected: priceIdx === i, onPick: () => setPriceIdx(i),
          }));

  return (
    <View style={styles.container}>
      {searchVisible || query ? (
      <View style={styles.searchRow}>
        <Ionicons name="search" size={18} color={colors.primary} />
        <TextInput
          style={styles.search}
          placeholder="Search products, brands..." autoFocus={searchVisible}
          placeholderTextColor={colors.textFaint}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.textFaint} />
          </Pressable>
        ) : null}
      </View>
      ) : null}
      <View style={styles.filterRow}>
        {chip('type', type ?? 'Type', !!type)}
        {chip('brand', brand ?? 'Brand', !!brand)}
        {chip('price', priceIdx === 0 ? 'Price' : PRICE_RANGES[priceIdx].label, priceIdx !== 0)}
        {(type || brand || priceIdx !== 0) && (
          <Pressable
            onPress={() => { setType(null); setBrand(null); setPriceIdx(0); }}
            style={styles.clearBtn}
          >
            <Text style={styles.clearText}>Clear ✕</Text>
          </Pressable>
        )}
      </View>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingTop: 10, paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(1, true)}
            tintColor={colors.primary}
          />
        }
        onEndReached={() => {
          if (hasMore && !loading) void load(page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          loading ? (
            <View style={styles.stateWrap}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={styles.empty}>Loading products…</Text>
            </View>
          ) : error ? (
            <View style={styles.stateWrap}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable style={styles.retryBtn} onPress={() => void load(1)}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.empty}>No products match those filters.</Text>
          )
        }
        renderItem={({ item }) => (
          <View>
            <ProductRow
              product={item}
              added={addedId === item.id}
              onPress={() =>
                router.push({ pathname: '/product/[id]', params: { id: item.id } })
              }
              onAdd={() => {
                add(item);
                setAddedId(item.id);
                setTimeout(() => setAddedId(null), 1500);
              }}
            />
            {addedId === item.id ? (
              <Pressable onPress={() => router.push('/cart')}>
                <Text style={styles.added}>Added to cart ✓  View cart ›</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      />
      <Modal visible={picker !== null} transparent animationType="slide">
        <Pressable style={styles.backdrop} onPress={() => setPicker(null)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.sheetTitle}>
              {picker === 'type' ? 'Type' : picker === 'brand' ? 'Brand' : 'Price'}
            </Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {pickerOptions.map((o) => (
                <Pressable
                  key={o.label}
                  style={styles.optionRow}
                  onPress={() => {
                    o.onPick();
                    setPicker(null);
                  }}
                >
                  <Text
                    style={[styles.optionText, o.selected && styles.optionSelected]}
                  >
                    {o.label}
                  </Text>
                  {o.selected ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff', paddingTop: 2 },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: colors.surfaceMuted, borderRadius: radius.pill,
    paddingHorizontal: 16, marginHorizontal: 16,
  },
  search: { flex: 1, color: colors.text, paddingVertical: 12 },
  filterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 26,
    paddingHorizontal: 18, paddingTop: 8, paddingBottom: 4,
  },
  filterChip: {
    flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 6,
  },
  filterChipActive: {},
  filterText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  filterTextActive: { color: colors.primary },
  clearBtn: { marginLeft: 'auto', paddingVertical: 6 },
  clearText: { color: colors.primary, fontSize: 12.5, fontWeight: '700' },
  stateWrap: { alignItems: 'center', gap: 12, padding: 24 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 24 },
  errorText: { color: colors.text, textAlign: 'center', marginTop: 24 },
  retryBtn: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 24, paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
  added: {
    color: colors.success, fontWeight: '700', fontSize: 12,
    marginHorizontal: 20, marginTop: -6, marginBottom: 8,
  },
  backdrop: {
    flex: 1, backgroundColor: 'rgba(20,16,28,0.45)', justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl, padding: 20, paddingBottom: 32,
  },
  sheetTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 8 },
  optionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  optionText: { color: colors.text, fontSize: 15 },
  optionSelected: { color: colors.primary, fontWeight: '800' },
});
