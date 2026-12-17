import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getSelectPage } from '@/api/driver.api';
import { fontSize, fontWeight, radius, spacing, useColors } from '@/theme';
import { BottomSheet } from './BottomSheet';

export interface SelectItem {
  value: string;
  label: string;
}

/** A list that lives on the server: it is searched there and loaded a page at a time while you scroll. */
export interface SelectSource {
  entity: string;
  params?: Record<string, string>;
}

export const VEHICLES: SelectSource = { entity: 'vehicles' };
export const GARAGES: SelectSource = { entity: 'vendors', params: { status: 'garage' } };
export const SPARE_VENDORS: SelectSource = { entity: 'vendors', params: { status: 'spare_parts' } };
export const TYRE_VENDORS: SelectSource = { entity: 'vendors', params: { status: 'tyre_hub' } };
export const SUPPLIERS: SelectSource = { entity: 'vendors', params: { status: 'spare_parts,garage' } };
export const JOB_CARDS: SelectSource = { entity: 'job-cards' };
export const STATIONS: SelectSource = { entity: 'fuel-stations' };
export const TRIPS: SelectSource = { entity: 'trips' };

interface SelectProps {
  value: string | null;
  onChange: (value: string) => void;
  /** A short fixed list. Leave out when `source` is given. */
  options?: SelectItem[];
  source?: SelectSource;
  /** The label of a value chosen elsewhere (already saved, or just created), before its page is loaded. */
  valueLabel?: string;
  /** Fetch the first page before the sheet is opened, so it is there if the signal drops afterwards. */
  preload?: boolean;
  placeholder?: string;
  label?: string;
  searchable?: boolean;
  disabled?: boolean;
}

const NONE: SelectItem[] = [];

export function Select({
  value,
  onChange,
  options = NONE,
  source,
  valueLabel,
  preload = false,
  placeholder = 'Select…',
  label,
  searchable = false,
  disabled = false,
}: SelectProps) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<SelectItem | null>(null);
  const paged = usePagedOptions(source, open || preload, query);

  const list = source ? paged.items : options;
  const selected =
    list.find((o) => o.value === value) ??
    (value && picked?.value === value ? picked : null) ??
    (value && valueLabel ? { value, label: valueLabel } : null);
  const filtered = useMemo(() => {
    if (source || !query) return list;
    const q = query.toLowerCase();
    return list.filter((o) => o.label.toLowerCase().includes(q));
  }, [list, query, source]);

  const close = (): void => {
    setOpen(false);
    setQuery('');
  };

  return (
    <View>
      {label ? <Text style={[styles.label, { color: c.textSecondary }]}>{label}</Text> : null}
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[styles.field, { backgroundColor: c.bgSurface, borderColor: c.border, opacity: disabled ? 0.5 : 1 }]}
      >
        <Text
          style={[styles.fieldText, { color: selected ? c.textPrimary : c.textTertiary }]}
          numberOfLines={1}
        >
          {selected ? selected.label : placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={c.textTertiary} />
      </Pressable>

      <BottomSheet visible={open} onClose={close} title={label ?? 'Select'} height={460}>
        {searchable || source ? (
          <View style={[styles.search, { backgroundColor: c.bgSunken }]}>
            <Ionicons name="search" size={16} color={c.textTertiary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search…"
              placeholderTextColor={c.textTertiary}
              style={[styles.searchInput, { color: c.textPrimary }]}
              autoCorrect={false}
            />
          </View>
        ) : null}
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.value}
          keyboardShouldPersistTaps="handled"
          onEndReached={source ? paged.loadMore : undefined}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => {
            const isSel = item.value === value;
            return (
              <Pressable
                style={styles.option}
                onPress={() => {
                  setPicked(item);
                  onChange(item.value);
                  close();
                }}
              >
                <Text style={[styles.optionText, { color: c.textPrimary }]} numberOfLines={1}>
                  {item.label}
                </Text>
                {isSel ? <Ionicons name="checkmark" size={18} color={c.success} /> : null}
              </Pressable>
            );
          }}
          ListFooterComponent={
            source && paged.loading ? (
              <ActivityIndicator style={styles.footer} color={c.textTertiary} />
            ) : source && paged.failed ? (
              <Pressable onPress={paged.retry} accessibilityRole="button">
                <Text style={[styles.empty, { color: c.textSecondary }]}>Could not load. Tap to try again.</Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            source && (paged.loading || paged.failed) ? undefined : (
              <Text style={[styles.empty, { color: c.textTertiary }]}>No options</Text>
            )
          }
        />
      </BottomSheet>
    </View>
  );
}

/** Page 1 when the sheet opens or the search changes (after a short pause), the next page when the list is scrolled near its end. */
function usePagedOptions(source: SelectSource | undefined, active: boolean, query: string) {
  const [items, setItems] = useState<SelectItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const state = useRef({ page: 0, hasMore: false, busy: false, run: 0, query: '' });
  const entity = source?.entity;
  const params = JSON.stringify(source?.params ?? {});

  const fetchPage = useCallback(
    async (page: number) => {
      if (!entity) return;
      const s = state.current;
      const run = s.run;
      s.busy = true;
      setLoading(true);
      setFailed(false);
      try {
        const res = await getSelectPage(entity, { ...(JSON.parse(params) as Record<string, string>), ...(query.trim() ? { search: query.trim() } : {}), page: String(page) });
        if (run !== s.run) return; // a newer search replaced this one
        s.page = page;
        s.hasMore = res.hasMore;
        setItems((prev) => {
          if (page === 1) return res.data;
          const seen = new Set(prev.map((o) => o.value));
          return [...prev, ...res.data.filter((o) => !seen.has(o.value))];
        });
      } catch {
        if (run === s.run) setFailed(true);
      } finally {
        if (run === s.run) {
          s.busy = false;
          setLoading(false);
        }
      }
    },
    [entity, params, query],
  );

  useEffect(() => {
    if (!active || !entity) return;
    const s = state.current;
    // a different search: the rows on screen no longer answer it
    if (s.query !== query) setItems([]);
    Object.assign(s, { run: s.run + 1, page: 0, hasMore: false, busy: true, query });
    setLoading(true);
    const t = setTimeout(() => void fetchPage(1), query ? 300 : 0);
    return () => clearTimeout(t);
  }, [active, entity, fetchPage, query]);

  const loadMore = useCallback(() => {
    const s = state.current;
    if (!s.busy && s.hasMore) void fetchPage(s.page + 1);
  }, [fetchPage]);
  const retry = useCallback(() => void fetchPage(state.current.page + 1), [fetchPage]);

  return { items, loading, failed, loadMore, retry };
}

const styles = StyleSheet.create({
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, marginBottom: spacing.xs },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 52,
  },
  fieldText: { flex: 1, fontSize: fontSize.md, marginRight: spacing.sm },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  searchInput: { flex: 1, fontSize: fontSize.md, paddingVertical: spacing.sm, marginLeft: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  optionText: { flex: 1, fontSize: fontSize.md, marginRight: spacing.sm },
  empty: { textAlign: 'center', paddingVertical: spacing.xl, fontSize: fontSize.sm },
  footer: { paddingVertical: spacing.md },
});
