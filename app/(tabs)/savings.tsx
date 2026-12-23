import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/api';
import { formatMoney, type Dashboard, type Progress, type UserChallenge } from '@/api/chalosave-api';
import { PageTitle, Pill, PrimaryButton, ProgressBar, Screen, SectionTitle, ui } from '@/components/AppUI';
import { palette } from '@/constants/Colors';
import { useSession } from '@/providers/SessionProvider';

const idempotencyKey = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => { const value = Math.floor(Math.random() * 16); return (letter === 'x' ? value : (value & 3) | 8).toString(16); });

const SavingsScreen = () => {

  const { user } = useSession(); const [challenge, setChallenge] = useState<UserChallenge | null>(null); const [progress, setProgress] = useState<Progress | null>(null); const [dashboard, setDashboard] = useState<Dashboard | null>(null); const [amount, setAmount] = useState('5.00'); const [saving, setSaving] = useState(false); const [loading, setLoading] = useState(false); const [pendingKey, setPendingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!api || !user) { setChallenge(null); setProgress(null); return; }
    setLoading(true);
    try { const [mine, home] = await Promise.all([api.myChallenges(), api.dashboard()]); const active = mine.items.find((item) => item.progress.status === 'ACTIVE') ?? mine.items[0]; setChallenge(active?.userChallenge ?? null); setProgress(active?.progress ?? null); setDashboard(home); }
    catch (error) { Alert.alert('Could not load savings', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => {
      load(); }, [load]);
  const record = () => {
    if (!user) { router.push('/login'); return; }
    if (!challenge || !api) { Alert.alert('No active challenge', 'Start a challenge first, then return here to record savings.'); return; }
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) { Alert.alert('Enter an amount', 'Use a positive amount such as 5 or 5.00.'); return; }
    const key = pendingKey ?? idempotencyKey(); setPendingKey(key);
    Alert.alert('Record this saving?', `This records K ${Number(amount).toFixed(2)} as money you saved independently.`, [{ text: 'Not yet', style: 'cancel' }, { text: 'Record saving', onPress: () => { void submit(key); } }]);
  };
  const submit = async (key: string) => {
    if (!api || !challenge) return; setSaving(true);
    try { const result = await api.recordSavings({ userChallengeId: challenge._id, amount }, key); setProgress(result.progress); setPendingKey(null); await load(); }
    catch (error) { Alert.alert('Could not record saving', `${error instanceof Error ? error.message : 'Please try again.'}\nTap “Record saving” again to retry safely.`); }
    finally { setSaving(false); }
  };
  return <Screen>
    <PageTitle eyebrow="Your savings space" title="My savings" />
    {!user ? <View style={[ui.card, styles.empty]}><Text style={styles.emptyTitle}>Keep your savings in one place</Text><Text style={styles.emptyCopy}>Sign in to record savings and follow your progress.</Text><PrimaryButton label="Sign in" onPress={() => router.push('/login')} compact /></View> : null}
    {challenge && progress ? <><View style={[ui.card, styles.overview]}><View style={styles.overviewTop}><View><Pill active>{progress.status.toLowerCase()} challenge</Pill><Text style={styles.overviewTitle}>{challenge.title}</Text><Text style={styles.overviewMeta}>{progress.daysRemaining} days to go · {formatMoney(progress.targetAmountMinor, progress.currency)} target</Text></View><Text style={styles.percent}>{Math.round(progress.percentage)}%</Text></View><ProgressBar value={progress.percentage} /><View style={styles.amounts}><Text style={styles.saved}>{formatMoney(progress.totalSavedMinor, progress.currency)} <Text style={styles.amountLabel}>reported</Text></Text><Text style={styles.remaining}>{formatMoney(progress.remainingMinor, progress.currency)} to go</Text></View></View>
      <View><SectionTitle title="Record a saving" /><View style={[ui.card, styles.form]}><Text style={styles.helper}>Enter the amount you saved for this challenge.</Text><TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="Savings amount in Kwacha" style={styles.input} /><PrimaryButton label={saving ? 'Recording…' : pendingKey ? 'Retry saving' : 'Record saving'} onPress={record} compact /></View></View>
    </> : user && !loading ? <View style={[ui.card, styles.empty]}><Text style={styles.emptyTitle}>No active challenge yet</Text><Text style={styles.emptyCopy}>Choose a challenge to begin tracking your reported savings.</Text><PrimaryButton label="Explore challenges" onPress={() => router.push('/explore')} compact /></View> : null}
    {loading ? <ActivityIndicator color={palette.rose} /> : null}
    <View style={styles.disclaimer}><Text style={styles.disclaimerTitle}>A gentle reminder</Text><Text style={styles.disclaimerText}>{dashboard?.disclaimer ?? 'ChaloSave only tracks the amounts you tell us you have saved. Your money remains with you.'}</Text></View>
  </Screen>;
}
export default SavingsScreen;

const styles = StyleSheet.create({
  overview: { gap: 14 }, overviewTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 }, overviewTitle: { color: palette.plum, fontSize: 21, fontWeight: '800', marginTop: 10 }, overviewMeta: { color: palette.mauve, fontSize: 11, marginTop: 4, maxWidth: 220 }, percent: { color: palette.rose, fontSize: 27, fontWeight: '800', paddingTop: 4 }, amounts: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 }, saved: { color: palette.plum, fontSize: 15, fontWeight: '800' }, amountLabel: { color: palette.mauve, fontSize: 11, fontWeight: '600' }, remaining: { color: palette.mauve, fontSize: 12, fontWeight: '700', textAlign: 'right' }, form: { gap: 12 }, helper: { color: palette.mauve, fontSize: 12, lineHeight: 17 }, input: { height: 50, borderRadius: 14, borderWidth: 1, borderColor: palette.border, color: palette.plum, fontSize: 17, fontWeight: '700', paddingHorizontal: 14 }, empty: { gap: 10 }, emptyTitle: { color: palette.plum, fontWeight: '800', fontSize: 16 }, emptyCopy: { color: palette.mauve, fontSize: 12, lineHeight: 17 }, disclaimer: { borderLeftWidth: 3, borderLeftColor: palette.blush, paddingLeft: 13 }, disclaimerTitle: { color: palette.plum, fontWeight: '800', fontSize: 12 }, disclaimerText: { color: palette.mauve, fontSize: 11, lineHeight: 16, marginTop: 4 },
});
