import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { brand, fontSize, fontWeight, radius, spacing, useColors } from '@/theme';
import { Input } from '@/components/ui/Input';
import { PhotoField } from '@/components/trip/PhotoField';
import * as ticketsApi from '@/api/tickets.api';
import { getCurrentCoords } from '@/utils/trip-capture';

export const MAX_SHEET_PHOTOS = 4;

/** A required first photo and up to three more. */
export function PhotoList({ label, uris, onChange }: { label: string; uris: string[]; onChange: (uris: string[]) => void }) {
  const c = useColors();
  const [adding, setAdding] = useState(false);
  const rows = uris.length === 0 || (adding && uris.length < MAX_SHEET_PHOTOS) ? uris.length + 1 : uris.length;
  return (
    <View style={{ gap: spacing.sm }}>
      {Array.from({ length: rows }, (_, i) => (
        <PhotoField
          key={i}
          label={i === 0 ? label : `${label} (${i + 1})`}
          uri={uris[i] ?? null}
          onChange={(uri) => {
            const next = [...uris];
            next[i] = uri;
            setAdding(false);
            onChange(next);
          }}
          allowGallery
        />
      ))}
      {uris.length > 0 && rows === uris.length && uris.length < MAX_SHEET_PHOTOS ? (
        <Pressable onPress={() => setAdding(true)} hitSlop={8}>
          <Text style={{ color: brand.teal, fontWeight: fontWeight.semibold, fontSize: fontSize.sm }}>+ Add another photo</Text>
        </Pressable>
      ) : null}
      {uris.length >= MAX_SHEET_PHOTOS ? <Text style={{ color: c.textTertiary, fontSize: fontSize.xs }}>You can add up to {MAX_SHEET_PHOTOS} photos.</Text> : null}
    </View>
  );
}

/** Shows where the driver is now (what is saved with the trip). */
export function LocationLine() {
  const c = useColors();
  const [text, setText] = useState('Finding your location…');
  const find = useCallback(async () => {
    setText('Finding your location…');
    try {
      const at = await getCurrentCoords();
      const plain = `${at.latitude.toFixed(4)}, ${at.longitude.toFixed(4)}`;
      setText(plain);
      // the place name is a nicety: not every device (or the browser) can look it up
      const place = (await Location.reverseGeocodeAsync(at).catch(() => []))[0];
      const name = [place?.district ?? place?.street, place?.city, place?.region].filter(Boolean).join(', ');
      if (name) setText(name);
    } catch {
      setText('Location is off. Turn it on, then tap here.');
    }
  }, []);
  useEffect(() => {
    void find();
  }, [find]);
  return (
    <Pressable onPress={() => void find()} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bgSunken, borderRadius: radius.md, padding: spacing.md }}>
      <Ionicons name="location" size={18} color={brand.teal} />
      <Text style={{ color: c.textPrimary, flex: 1, fontSize: fontSize.sm }}>{text}</Text>
    </Pressable>
  );
}

export function FundField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Input
      label="Request fund (₹) - leave empty if not needed"
      value={value}
      onChangeText={(v) => onChange(v.replace(/[^0-9]/g, ''))}
      keyboardType="number-pad"
      placeholder="Amount in INR"
      leftIcon="cash-outline"
    />
  );
}

/** A fund request reaches the office as a ticket. Returns false if it could not be sent (the trip itself is saved). */
export async function requestFund(amount: string, trip: { id: string; tripNumber: string }): Promise<boolean> {
  const rupees = Number(amount);
  if (!rupees) return true;
  try {
    await ticketsApi.createTicket({
      tripId: trip.id,
      issueType: 'driver_advance',
      priority: 'high',
      title: `Fund request ₹${rupees.toLocaleString('en-IN')}`,
      description: `Fund request of ₹${rupees.toLocaleString('en-IN')} for trip ${trip.tripNumber}.`,
    });
    return true;
  } catch {
    return false;
  }
}
