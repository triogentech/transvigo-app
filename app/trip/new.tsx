import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fontSize, radius, spacing, status as st, useColors } from '@/theme';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { PhotoField } from '@/components/trip/PhotoField';
import { FundField, LocationLine, PhotoList, requestFund } from '@/components/trip/SimpleTripFields';
import * as tripsApi from '@/api/trips.api';
import { errMessage, isNetworkError } from '@/api/client';
import { showToast } from '@/store/toast.store';
import { useUpdateStore } from '@/store/update.store';
import { useDriverMe } from '@/hooks/useDriverMe';
import { useActiveTrip } from '@/hooks/useActiveTrip';

/**
 * The driver creates a trip after leaving: RPS / trip number, dispatch time, from, to, TAT, the odometer with its
 * photo and the trip sheet photo. It starts running at once and waits for the office to approve it; the office
 * adds the freight, vendor and touching points.
 */
export default function NewTripScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { me } = useDriverMe();
  const { refresh } = useActiveTrip();

  const [odometer, setOdometer] = useState('');
  const [odoPhoto, setOdoPhoto] = useState<string | null>(null);
  const [sheetPhotos, setSheetPhotos] = useState<string[]>([]);
  const [fund, setFund] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vehicle = me?.currentVehicle ?? null;
  const minimum = vehicle?.odometerReading ?? 0;

  const submit = async (): Promise<void> => {
    if (busy) return;
    setError(null);
    const km = Number(odometer);
    if (!odometer.trim() || !Number.isInteger(km) || km < 0) return setError('Enter the odometer reading in whole kilometres');
    if (km < minimum) return setError(`The odometer can’t be lower than the last reading (${minimum.toLocaleString('en-IN')} km)`);
    if (!odoPhoto) return setError('Take a photo of the odometer');
    if (sheetPhotos.length === 0) return setError('Take a photo of the trip sheet');

    setBusy(true);
    try {
      const trip = await tripsApi.createDriverTrip({
        startOdometer: km,
      });
      // The trip exists now. If a photo does not go through (bad network), it can be added from the trip screen.
      const failed: string[] = [];
      try {
        await tripsApi.uploadAttachment(trip.id, 'start_odometer', odoPhoto);
      } catch {
        failed.push('odometer photo');
      }
      for (const [i, uri] of sheetPhotos.entries()) {
        try {
          await tripsApi.uploadAttachment(trip.id, 'trip_sheet', uri, i);
        } catch {
          failed.push(`trip sheet photo ${i + 1}`);
        }
      }
      if (!(await requestFund(fund, trip))) failed.push('fund request (raise it from Report Issue)');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast({
        type: failed.length ? 'info' : 'success',
        message: failed.length ? `Trip created, but these did not go through: ${failed.join(', ')}.` : 'Trip created. The office will approve it.',
      });
      void refresh();
      void useUpdateStore.getState().refreshActiveTrip();
      router.replace(`/trip/${trip.id}`);
    } catch (e) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(isNetworkError(e) ? 'You need an internet connection to create the trip. Please try again when connected.' : errMessage(e, 'Could not create the trip'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bgPage }}>
      <ScreenHeader title="Create trip" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]} keyboardShouldPersistTaps="handled">
          <View style={[styles.summary, { backgroundColor: c.bgCard, borderColor: c.border }]}>
            <Text style={{ color: c.textSecondary, fontSize: fontSize.sm }}>
              {vehicle ? `Vehicle ${vehicle.vehicleNumber}` : 'No vehicle assigned to you yet'}
            </Text>
            <Text style={{ color: c.textSecondary, fontSize: fontSize.sm }}>
              Use this when you have already left. The office is told and will approve the trip.
            </Text>
          </View>

          <Input
            label="Odometer reading (km)"
            value={odometer}
            onChangeText={(v) => setOdometer(v.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder={minimum ? `Last reading ${minimum.toLocaleString('en-IN')}` : 'e.g. 125430'}
            leftIcon="speedometer-outline"
          />
          <PhotoField label="Photo of the odometer" uri={odoPhoto} onChange={setOdoPhoto} />
          <PhotoList label="Photo of the trip sheet" uris={sheetPhotos} onChange={setSheetPhotos} />
          <LocationLine />
          <FundField value={fund} onChange={setFund} />

          {error ? <Text style={{ color: st.danger, fontSize: fontSize.sm }}>{error}</Text> : null}

          <Button size="lg" fullWidth loading={busy} leftIcon="add-circle" onPress={() => void submit()}>
            Submit
          </Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  summary: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
});
