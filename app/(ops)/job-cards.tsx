import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { brand, fontSize, fontWeight, radius, spacing, useColors } from '@/theme';
import { Button } from '@/components/ui/Button';
import { ConfirmBottomSheet } from '@/components/ui/ConfirmBottomSheet';
import { CardReplies } from '@/components/ops/CardReplies';
import { VendorFormModal } from '@/components/ops/VendorFormModal';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { ReportMeta } from '@/components/maintenance/ReportMeta';
import { OpsListScaffold } from '@/components/ops/OpsListScaffold';
import { OpsModal } from '@/components/ops/OpsModal';
import { useOpsList } from '@/hooks/useOpsList';
import { useMyWorkScope } from '@/hooks/useMyWorkScope';
import { showToast } from '@/store/toast.store';
import { errMessage } from '@/api/client';
import * as ops from '@/api/ops.api';
import { formatDateTime } from '@/utils/format';
import type { JobCardStatus, SelectOption } from '@/types/ops.types';

const STATUS: Record<JobCardStatus, { label: string; color: string }> = {
  open: { label: 'Open', color: '#0EA5C5' },
  in_progress: { label: 'In Progress', color: '#D97706' },
  quality_check: { label: 'Quality Check', color: '#7C3AED' },
  closed: { label: 'Closed', color: '#16A34A' },
  cancelled: { label: 'Cancelled', color: '#9CA3AF' },
};

export default function OpsJobCards() {
  const c = useColors();
  const router = useRouter();
  // Operations see only the job cards assigned to them; Admin / Staff see all.
  const { onlyMine, userId } = useMyWorkScope();
  const fetchJobCards = useCallback(() => ops.getJobCards(onlyMine && userId ? userId : undefined), [onlyMine, userId]);
  const { items, loading, error, reload } = useOpsList(fetchJobCards);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [vehicles, setVehicles] = useState<SelectOption[]>([]);
  const [garages, setGarages] = useState<SelectOption[]>([]);
  // the card that asked for "+ New garage vendor", and the card being closed
  const [newGarageFor, setNewGarageFor] = useState<string | null>(null);
  const [closing, setClosing] = useState<{ id: string; number: string } | null>(null);
  const [form, setForm] = useState({ vehicleId: '', complaint: '', odo: '', garageId: '' });

  useEffect(() => {
    ops.getVehicleOptions().then(setVehicles).catch(() => undefined);
    ops.getVendorOptionsByType('garage').then(setGarages).catch(() => undefined);
  }, []);

  const setGarage = async (id: string, garageId: string) => {
    try {
      await ops.setJobCardGarage(id, garageId);
      await reload();
    } catch (e) {
      showToast({ type: 'error', message: errMessage(e) });
    }
  };

  const submit = useCallback(async () => {
    if (!form.vehicleId) return showToast({ type: 'error', message: 'Select a vehicle' });
    if (!form.complaint.trim()) return showToast({ type: 'error', message: 'Enter the complaint' });
    setSubmitting(true);
    try {
      // A job card an Operations user creates is theirs (otherwise the rotation could hand it to someone else and it would vanish from their list).
      await ops.createJobCard({ vehicleId: form.vehicleId, driverComplaint: form.complaint.trim(), entryOdometer: form.odo ? Number(form.odo) : 0, garageId: form.garageId || null, ...(onlyMine && userId ? { supervisorId: userId } : {}) });
      showToast({ type: 'success', message: 'Job card created' });
      setOpen(false);
      setForm({ vehicleId: '', complaint: '', odo: '', garageId: '' });
      await reload();
    } catch (e) {
      showToast({ type: 'error', message: errMessage(e) });
    } finally {
      setSubmitting(false);
    }
  }, [form, reload, onlyMine, userId]);

  const changeStatus = async (id: string, s: JobCardStatus) => {
    try {
      await ops.setJobCardStatus(id, s);
      await reload();
    } catch (e) {
      showToast({ type: 'error', message: errMessage(e) });
    }
  };

  return (
    <OpsListScaffold
      title={onlyMine ? 'My Job Cards' : 'Job Cards'}
      loading={loading}
      error={error}
      empty={items.length === 0}
      onRefresh={reload}
      onAdd={() => setOpen(true)}
      emptyText={onlyMine ? 'No job cards are assigned to you right now.' : undefined}
    >
      {items.map((jc) => (
        <Card key={jc.id} style={styles.card}>
          <Pressable onPress={() => router.push(`/job-card/${jc.id}`)} style={{ gap: spacing.xs }}>
          <View style={styles.row}>
            <Text style={[styles.num, { color: c.textPrimary }]}>{jc.jobCardNumber}</Text>
            <View style={[styles.pill, { backgroundColor: `${STATUS[jc.status].color}1A` }]}>
              <Text style={{ color: STATUS[jc.status].color, fontSize: fontSize.xs, fontWeight: fontWeight.semibold }}>{STATUS[jc.status].label}</Text>
            </View>
          </View>
          <Text style={[styles.meta, { color: c.textSecondary }]}>{jc.vehicle?.vehicleNumber ?? '—'} · ₹{Number(jc.totalJobCost).toLocaleString('en-IN')}</Text>
          <Text style={[styles.meta, { color: c.textSecondary }]}>
            Created {formatDateTime(jc.entryTime)} · Odometer {Number(jc.entryOdometer).toLocaleString('en-IN')} km
          </Text>
          <Text style={[styles.meta, { color: c.textTertiary }]}>Reported issue</Text>
          <Text style={[styles.complaint, { color: c.textPrimary }]}>{jc.driverComplaint}</Text>
          {jc.source === 'driver_report' ? <ReportMeta priority={jc.priority} responseStatus={jc.responseStatus} sla={jc.sla} /> : null}
          <Text style={{ color: c.textTertiary, fontSize: fontSize.xs }}>
            {jc._count?.messages ? `${jc._count.messages} message${jc._count.messages === 1 ? '' : 's'} · ` : ''}Tap to open
          </Text>
          </Pressable>
          <CardReplies
            load={() => ops.getJobCardMessages(jc.id)}
            send={(body) => ops.postJobCardMessage(jc.id, body)}
            onSent={() => void reload()}
            closedNote={jc.responseStatus === 'resolved' || jc.status === 'closed' || jc.status === 'cancelled' ? 'This job card is finished. No more replies.' : undefined}
          />
          {jc.status !== 'closed' && jc.status !== 'cancelled' ? (
            <>
              <Select value={jc.garage?.id ?? null} onChange={(v) => setGarage(jc.id, v)} options={garages} label="Assigned to garage vendor" placeholder="Not assigned" searchable />
              <Pressable onPress={() => setNewGarageFor(jc.id)} hitSlop={8}>
                <Text style={{ color: brand.teal, fontSize: fontSize.sm, fontWeight: fontWeight.semibold }}>+ New garage vendor</Text>
              </Pressable>
              <Button variant="secondary" size="sm" leftIcon="checkmark-circle" onPress={() => setClosing({ id: jc.id, number: jc.jobCardNumber })}>
                Close job card
              </Button>
            </>
          ) : jc.garage ? (
            <Text style={[styles.meta, { color: c.textTertiary }]}>Garage: {jc.garage.name}</Text>
          ) : null}
        </Card>
      ))}

      <OpsModal open={open} onClose={() => setOpen(false)} title="New Job Card" onSubmit={submit} submitting={submitting} submitLabel="Create">
        <Select value={form.vehicleId || null} onChange={(v) => setForm((f) => ({ ...f, vehicleId: v }))} options={vehicles} label="Vehicle" placeholder="Select vehicle" searchable />
        <Input label="Driver Complaint" value={form.complaint} onChangeText={(v) => setForm((f) => ({ ...f, complaint: v }))} placeholder="What was reported?" multiline />
        <Input label="Entry Odometer (km)" value={form.odo} onChangeText={(v) => setForm((f) => ({ ...f, odo: v }))} keyboardType="numeric" placeholder="0" />
        <Select value={form.garageId || null} onChange={(v) => setForm((f) => ({ ...f, garageId: v }))} options={garages} label="Garage (optional)" placeholder="Unassigned" />
      </OpsModal>

      <VendorFormModal
        open={newGarageFor !== null}
        fixedType="garage"
        onClose={() => setNewGarageFor(null)}
        onSaved={(v) => {
          ops.getVendorOptionsByType('garage').then(setGarages).catch(() => undefined);
          if (newGarageFor) void setGarage(newGarageFor, v.id);
        }}
      />
      <ConfirmBottomSheet
        visible={closing !== null}
        onClose={() => setClosing(null)}
        onConfirm={() => {
          const id = closing?.id;
          setClosing(null);
          if (id) void changeStatus(id, 'closed');
        }}
        title="Close this job card?"
        message={closing?.number ?? ''}
        confirmLabel="Close job card"
      />
    </OpsListScaffold>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  num: { fontSize: fontSize.md, fontWeight: fontWeight.bold },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full },
  meta: { fontSize: fontSize.sm },
  complaint: { fontSize: fontSize.sm, marginVertical: spacing.xs },
});
