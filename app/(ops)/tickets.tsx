import { ZoomableImage } from '@/components/ui/ZoomableImage';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fontSize, fontWeight, radius, spacing, useColors } from '@/theme';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ConfirmBottomSheet } from '@/components/ui/ConfirmBottomSheet';
import { CardReplies } from '@/components/ops/CardReplies';
import { getTicketMessages, postTicketMessage } from '@/api/tickets.api';
import { OpsListScaffold } from '@/components/ops/OpsListScaffold';
import { useOpsList } from '@/hooks/useOpsList';
import { useMyWorkScope } from '@/hooks/useMyWorkScope';
import { showToast } from '@/store/toast.store';
import { errMessage, api } from '@/api/client';
import type { Paginated, Ticket, TicketStatus } from '@/types/api.types';

const STATUS: Record<TicketStatus, { label: string; color: string }> = {
  open: { label: 'Open', color: '#2563EB' },
  acknowledged: { label: 'Acknowledged', color: '#0EA5C5' },
  in_progress: { label: 'In Progress', color: '#D97706' },
  resolved: { label: 'Resolved', color: '#16A34A' },
  closed: { label: 'Closed', color: '#9CA3AF' },
};
const PRIORITY_COLOR: Record<string, string> = { critical: '#DC2626', high: '#EA580C', medium: '#D97706', low: '#9CA3AF' };

export default function OpsTickets() {
  const c = useColors();
  // Operations see only the tickets assigned to them; Admin / Staff see all.
  const { onlyMine, userId } = useMyWorkScope();
  const fetchTickets = useCallback(async (): Promise<Ticket[]> => {
    const res = await api.get<Paginated<Ticket>>('/api/tickets', { params: { page: 1, pageSize: 100, ...(onlyMine && userId ? { assignedTo: userId } : {}) } });
    return res.data.data;
  }, [onlyMine, userId]);
  const { items, loading, error, reload } = useOpsList(fetchTickets);
  const [closing, setClosing] = useState<Ticket | null>(null);

  const close = async (id: string) => {
    try {
      await api.put(`/api/tickets/${id}/status`, { status: 'closed' });
      showToast({ type: 'success', message: 'Ticket closed' });
      await reload();
    } catch (e) {
      showToast({ type: 'error', message: errMessage(e) });
    }
  };

  return (
    <OpsListScaffold
      title={onlyMine ? 'My Tickets' : 'Tickets'}
      loading={loading}
      error={error}
      empty={items.length === 0}
      onRefresh={reload}
      emptyText={onlyMine ? 'No tickets are assigned to you right now.' : undefined}
    >
      {items.map((t) => (
        <Card key={t.id} style={styles.card} accentColor={PRIORITY_COLOR[t.priority] ?? '#9CA3AF'}>
          <View style={styles.row}>
            <Text style={[styles.num, { color: c.textPrimary }]}>{t.ticketNumber}</Text>
            <View style={[styles.pill, { backgroundColor: `${STATUS[t.status].color}1A` }]}>
              <Text style={{ color: STATUS[t.status].color, fontSize: fontSize.xs, fontWeight: fontWeight.semibold }}>{STATUS[t.status].label}</Text>
            </View>
          </View>
          <Text style={[styles.title, { color: c.textPrimary }]} numberOfLines={2}>{t.title}</Text>
          <Text style={[styles.meta, { color: c.textSecondary }]}>
            {t.vehicle?.vehicleNumber ?? '—'} · <Text style={{ color: PRIORITY_COLOR[t.priority], fontWeight: fontWeight.semibold }}>{t.priority.toUpperCase()}</Text>
          </Text>
          {t.photoUrl ? <ZoomableImage uri={t.photoUrl} style={styles.photo} /> : null}
          {t.acknowledgedByUser ? <Text style={[styles.meta, { color: c.textTertiary }]}>Replied by {t.acknowledgedByUser.username}</Text> : null}
          {t.closedByUser ? <Text style={[styles.meta, { color: c.textTertiary }]}>Closed by {t.closedByUser.username}</Text> : null}
          <CardReplies
            load={() => getTicketMessages(t.id)}
            send={(body) => postTicketMessage(t.id, body)}
            onSent={() => void reload()}
            closedNote={t.status === 'resolved' || t.status === 'closed' ? 'This ticket is finished. No more replies.' : undefined}
          />
          {t.status !== 'closed' ? (
            <Button variant="secondary" size="sm" leftIcon="checkmark-circle" onPress={() => setClosing(t)}>
              Close ticket
            </Button>
          ) : null}
        </Card>
      ))}
      <ConfirmBottomSheet
        visible={closing !== null}
        onClose={() => setClosing(null)}
        onConfirm={() => {
          const id = closing?.id;
          setClosing(null);
          if (id) void close(id);
        }}
        title="Close this ticket?"
        message={closing?.ticketNumber ?? ''}
        confirmLabel="Close ticket"
      />
    </OpsListScaffold>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  num: { fontSize: fontSize.md, fontWeight: fontWeight.bold },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full },
  title: { fontSize: fontSize.sm, marginVertical: 2 },
  meta: { fontSize: fontSize.sm },
  photo: { width: '100%', height: 150, borderRadius: radius.md, marginTop: spacing.xs },
});
