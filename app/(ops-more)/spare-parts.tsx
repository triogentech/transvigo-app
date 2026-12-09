import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fontSize, fontWeight, spacing, status as st, useColors } from '@/theme';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { OpsListScaffold } from '@/components/ops/OpsListScaffold';
import { OpsModal } from '@/components/ops/OpsModal';
import { VendorFormModal } from '@/components/ops/VendorFormModal';
import { useOpsList } from '@/hooks/useOpsList';
import { showToast } from '@/store/toast.store';
import { errMessage } from '@/api/client';
import { useMyWorkScope } from '@/hooks/useMyWorkScope';
import { Button } from '@/components/ui/Button';
import * as ops from '@/api/ops.api';
import type { JobCard, PaymentMode, SelectOption } from '@/types/ops.types';

const num = (v: string | number) => Number(v);
type Line = { partName: string; qty: string; cost: string };
const EMPTY_LINE: Line = { partName: '', qty: '', cost: '' };
const EMPTY = { vehicleId: '', jobCardId: '', garageId: '', vendorId: '', notes: '', paymentMode: 'credit' as PaymentMode };
const MODE_OPTS: SelectOption[] = [{ value: 'cash', label: 'Cash' }, { value: 'credit', label: 'Credit' }];

export default function OpsSpareParts() {
  const c = useColors();
  const { items, loading, error, reload } = useOpsList(ops.getIssueSlips);
  const { onlyMine, userId } = useMyWorkScope();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [lines, setLines] = useState<Line[]>([{ ...EMPTY_LINE }]);
  const [vehicles, setVehicles] = useState<SelectOption[]>([]);
  const [openCards, setOpenCards] = useState<JobCard[] | null>(null);
  const [vendorForm, setVendorForm] = useState(false);
  const [work, setWork] = useState('');
  const [creatingCard, setCreatingCard] = useState(false);
  const [garages, setGarages] = useState<SelectOption[]>([]);
  const [vendors, setVendors] = useState<SelectOption[]>([]);

  useEffect(() => {
    ops.getVehicleOptions().then(setVehicles).catch(() => undefined);
    ops.getVendorOptionsByType('garage').then(setGarages).catch(() => undefined);
    ops.getVendorOptionsByType('spare_parts').then(setVendors).catch(() => undefined);
  }, []);

  // Choosing a vehicle fetches its open job card(s): the newest is linked, and the slip's cost is added to it.
  const pickVehicle = (vehicleId: string): void => {
    setForm((f) => ({ ...f, vehicleId, jobCardId: '' }));
    setOpenCards(null);
    ops
      .getOpenJobCards(vehicleId)
      .then((cards) => {
        setOpenCards(cards);
        setForm((f) => (f.vehicleId === vehicleId ? { ...f, jobCardId: cards[0]?.id ?? '' } : f));
      })
      .catch(() => setOpenCards([]));
  };

  const createCard = async (): Promise<void> => {
    if (!work.trim()) return showToast({ type: 'error', message: 'Write what work the job card is for' });
    setCreatingCard(true);
    try {
      await ops.createJobCard({ vehicleId: form.vehicleId, driverComplaint: work.trim(), entryOdometer: 0, garageId: form.garageId || null, ...(onlyMine && userId ? { supervisorId: userId } : {}) });
      setWork('');
      pickVehicle(form.vehicleId);
    } catch (e) {
      showToast({ type: 'error', message: errMessage(e) });
    } finally {
      setCreatingCard(false);
    }
  };

  const setLine = (i: number, k: keyof Line, v: string) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, [k]: v } : l)));
  const addLine = () => setLines((ls) => [...ls, { ...EMPTY_LINE }]);
  const removeLine = (i: number) => setLines((ls) => (ls.length === 1 ? ls : ls.filter((_, idx) => idx !== i)));

  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0);

  const reset = () => { setForm(EMPTY); setLines([{ ...EMPTY_LINE }]); setOpenCards(null); };

  const submit = useCallback(async () => {
    if (!form.vehicleId) return showToast({ type: 'error', message: 'Select a vehicle' });
    if (!form.jobCardId) return showToast({ type: 'error', message: 'Create a job card for this vehicle first' });
    if (!form.vendorId) return showToast({ type: 'error', message: 'Select the spare parts vendor' });
    const valid = lines.filter((l) => l.partName.trim() && Number(l.qty) > 0);
    if (valid.length === 0) return showToast({ type: 'error', message: 'Add at least one part (name + qty)' });
    setSubmitting(true);
    try {
      const slip = await ops.createIssueSlip({
        vehicleId: form.vehicleId,
        paymentMode: form.paymentMode,
        jobCardId: form.jobCardId || null,
        garageId: form.garageId || null,
        vendorId: form.vendorId || null,
        notes: form.notes.trim() || null,
        items: valid.map((l) => ({ partName: l.partName.trim(), qtyIssued: Number(l.qty), unitCost: l.cost ? Number(l.cost) : 0 })),
      });
      showToast({ type: 'success', message: `Created ${slip.slipNumber}` });
      setOpen(false); reset(); await reload();
    } catch (e) { showToast({ type: 'error', message: errMessage(e) }); }
    finally { setSubmitting(false); }
  }, [form, lines, reload]);

  return (
    <OpsListScaffold title="Spare Parts" loading={loading} error={error} empty={items.length === 0} onRefresh={reload} onAdd={() => { reset(); setOpen(true); }}>
      {items.map((s) => (
        <Card key={s.id} style={styles.card}>
          <View style={styles.row}>
            <Text style={[styles.ref, { color: c.textPrimary }]}>{s.slipNumber}</Text>
            <Text style={{ color: c.textSecondary, fontSize: fontSize.sm, fontWeight: fontWeight.semibold }}>
              {s.paymentMode === 'cash' ? 'Cash' : 'Credit'} · ₹{num(s.totalSlipValue).toLocaleString('en-IN')}
            </Text>
          </View>
          <Text style={[styles.meta, { color: c.textSecondary }]}>
            {s.vehicle?.vehicleNumber ?? '—'}{s.jobCard ? ` · ${s.jobCard.jobCardNumber}` : ''}{s.garage ? ` · ${s.garage.name}` : ''} · {s.items?.length ?? 0} item(s)
          </Text>
          {(s.items ?? []).slice(0, 4).map((it) => (
            <Text key={it.id} style={[styles.line, { color: c.textTertiary }]}>• {it.partName} × {num(it.qtyIssued)}{num(it.unitCost) > 0 ? ` @ ₹${num(it.unitCost)}` : ''}</Text>
          ))}
        </Card>
      ))}

      <OpsModal open={open} onClose={() => setOpen(false)} title="New Issue Slip" onSubmit={submit} submitting={submitting} submitLabel="Create Slip">
        <Select value={form.vehicleId || null} onChange={pickVehicle} options={vehicles} label="Vehicle" placeholder="Select" searchable />
        {form.vehicleId ? (
          openCards === null ? (
            <Text style={{ color: c.textTertiary, fontSize: fontSize.sm }}>Finding the open job card…</Text>
          ) : openCards.length === 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: st.warning, fontSize: fontSize.sm, fontWeight: fontWeight.semibold }}>No active job card for this vehicle. Create one first.</Text>
              <Input label="Work for the new job card" value={work} onChangeText={setWork} placeholder="e.g. Brake repair" />
              <Button variant="secondary" size="sm" leftIcon="add-circle" loading={creatingCard} onPress={() => void createCard()}>
                Create job card
              </Button>
            </View>
          ) : (
            <Select
              value={form.jobCardId || null}
              onChange={(v) => setForm((f) => ({ ...f, jobCardId: v }))}
              options={openCards.map((j) => ({ value: j.id, label: `${j.jobCardNumber} · ${j.driverComplaint.slice(0, 40)}` }))}
              label={openCards.length === 1 ? 'Job card (linked automatically)' : 'Job card (newest selected)'}
              placeholder="None"
            />
          )
        ) : null}
        <Select value={form.paymentMode} onChange={(v) => setForm((f) => ({ ...f, paymentMode: v as PaymentMode }))} options={MODE_OPTS} label="Bought on" />
        <Select value={form.garageId || null} onChange={(v) => setForm((f) => ({ ...f, garageId: v }))} options={garages} label="Garage / workshop (optional)" placeholder="None" searchable />
        <Select value={form.vendorId || null} onChange={(v) => setForm((f) => ({ ...f, vendorId: v }))} options={vendors} label="Spare parts vendor" placeholder="Select" searchable />
        <Pressable onPress={() => setVendorForm(true)} hitSlop={8}>
          <Text style={{ color: st.info, fontSize: fontSize.sm, fontWeight: fontWeight.semibold }}>+ New spare parts vendor</Text>
        </Pressable>

        <View style={styles.partsHead}>
          <Text style={[styles.partsLabel, { color: c.textSecondary }]}>Parts</Text>
          <Pressable onPress={addLine} hitSlop={8}><Text style={{ color: st.info, fontSize: fontSize.sm, fontWeight: fontWeight.semibold }}>+ Add part</Text></Pressable>
        </View>
        {lines.map((l, i) => (
          <View key={i} style={styles.lineRow}>
            <View style={{ flex: 1 }}>
              <Input label={i === 0 ? 'Part name' : ''} value={l.partName} onChangeText={(v) => setLine(i, 'partName', v)} placeholder="e.g. Brake pad" />
            </View>
            <View style={{ width: 64 }}>
              <Input label={i === 0 ? 'Qty' : ''} value={l.qty} onChangeText={(v) => setLine(i, 'qty', v)} keyboardType="numeric" />
            </View>
            <View style={{ width: 80 }}>
              <Input label={i === 0 ? 'Cost ₹' : ''} value={l.cost} onChangeText={(v) => setLine(i, 'cost', v)} keyboardType="numeric" />
            </View>
            <Pressable onPress={() => removeLine(i)} hitSlop={8} style={{ paddingBottom: spacing.sm }}>
              <Text style={{ color: lines.length === 1 ? c.textTertiary : st.danger, fontSize: fontSize.lg }}>✕</Text>
            </Pressable>
          </View>
        ))}
        <Text style={{ color: c.textTertiary, fontSize: fontSize.xs }}>Total: ₹{total.toLocaleString('en-IN')}</Text>
        <Input label="Notes (optional)" value={form.notes} onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))} placeholder="Remarks" />
      </OpsModal>

      <VendorFormModal
        open={vendorForm}
        fixedType="spare_parts"
        onClose={() => setVendorForm(false)}
        onSaved={(v) => {
          ops.getVendorOptionsByType('spare_parts').then(setVendors).catch(() => undefined);
          setForm((f) => ({ ...f, vendorId: v.id }));
        }}
      />
    </OpsListScaffold>
  );
}

const styles = StyleSheet.create({
  card: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ref: { fontSize: fontSize.md, fontWeight: fontWeight.bold },
  meta: { fontSize: fontSize.sm, marginBottom: spacing.xs },
  line: { fontSize: fontSize.xs },
  partsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  partsLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  lineRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
});
