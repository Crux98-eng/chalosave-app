import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { api } from '@/api';
import { formatMoney, type UserSummary } from '@/api/chalosave-api';
import { PageTitle, PrimaryButton, Screen, SectionTitle, ui } from '@/components/AppUI';
import { palette } from '@/constants/Colors';
import { useSession } from '@/providers/SessionProvider';

const ProfileScreen = () => {
  const { user, setUser, signOut } = useSession(); const [summary, setSummary] = useState<UserSummary | null>(null); const [loading, setLoading] = useState(false); const [updating, setUpdating] = useState(false);
  const load = useCallback(async () => { if (!api || !user) { setSummary(null); return; } setLoading(true); try { const [me, nextSummary] = await Promise.all([api.me(), api.summary()]); setUser(me.user); setSummary(nextSummary); } catch (error) { Alert.alert('Could not load profile', error instanceof Error ? error.message : 'Please try again.'); } finally { setLoading(false); } }, [setUser, user]);
  useEffect(() => { void load(); }, [load]);
  const update = async (key: 'private' | 'reminders', value: boolean) => { if (!api || !user) return; setUpdating(true); try { const body = key === 'private' ? { privacy: { ...user.privacy, profileVisible: value } } : { preferences: { ...user.preferences, reminders: value } }; const result = await api.updateProfile(body); setUser(result.user); } catch (error) { Alert.alert('Could not update preference', error instanceof Error ? error.message : 'Please try again.'); } finally { setUpdating(false); } };
  const logout = async () => { try { await signOut(); router.replace('/'); } catch (error) { Alert.alert('Could not log out', error instanceof Error ? error.message : 'Please try again.'); } };
  if (!user) return <Screen><PageTitle eyebrow="Your space" title="Profile" /><View style={[ui.card, styles.guest]}><Text style={styles.guestTitle}>Your ChaloSave account</Text><Text style={styles.guestCopy}>Sign in to manage preferences and see your reported savings.</Text><PrimaryButton label="Sign in" onPress={() => router.push('/login')} /></View></Screen>;
  const initial = user.fullName.slice(0, 1).toUpperCase();
  return <Screen><PageTitle eyebrow="Your space" title="Profile" />
    <View style={[ui.card, styles.personCard]}><View style={styles.avatar}><Text style={styles.avatarInitial}>{initial}</Text></View><View style={styles.personCopy}><Text style={styles.name}>{user.fullName}</Text><Text style={styles.email}>{user.email}</Text><Text style={styles.status}>Growing saver</Text></View></View>
    <View style={styles.summary}><Summary label="Reported saved" value={summary ? formatMoney(summary.totalRecordedMinor, summary.currency) : '—'} /><Summary label="Active challenges" value={String(summary?.activeChallenges ?? '—')} /><Summary label="Challenges done" value={String(summary?.completedChallenges ?? '—')} /></View>
    {loading ? <ActivityIndicator color={palette.rose} /> : null}
    <View><SectionTitle title="Preferences" /><View style={[ui.card, styles.settings]}><Setting label="Private profile" detail="Keep your savings private" value={user.privacy.profileVisible} onChange={(value) => void update('private', value)} disabled={updating} /><View style={styles.divider} /><Setting label="Gentle reminders" detail="A little nudge when you need it" value={user.preferences.reminders} onChange={(value) => void update('reminders', value)} disabled={updating} /></View></View>
    <View><SectionTitle title="Account" /><Pressable onPress={() => void logout()} style={[ui.card, styles.logoutButton]}><Text style={styles.logout}>Log out</Text><Text style={styles.logout}>›</Text></Pressable></View>
  </Screen>;
};

const Summary = ({ label, value }: { label: string; value: string }) => <View style={styles.summaryItem}><Text style={styles.summaryValue}>{value}</Text><Text style={styles.summaryLabel}>{label}</Text></View>;
const Setting = ({ label, detail, value, onChange, disabled }: { label: string; detail: string; value: boolean; onChange: (value: boolean) => void; disabled: boolean }) => <View style={styles.setting}><View><Text style={styles.settingLabel}>{label}</Text><Text style={styles.settingDetail}>{detail}</Text></View><Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ false: '#E7D5DE', true: palette.blush }} thumbColor={value ? palette.rose : '#FFFFFF'} accessibilityLabel={label} /></View>;

export default ProfileScreen;
const styles = StyleSheet.create({
  personCard: { flexDirection: 'row', alignItems: 'center', gap: 13 }, avatar: { width: 61, height: 61, borderRadius: 31, backgroundColor: palette.rose, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: palette.blush }, avatarInitial: { color: palette.white, fontSize: 21, fontWeight: '800' }, personCopy: { flex: 1, gap: 3 }, name: { color: palette.plum, fontSize: 17, fontWeight: '800' }, email: { color: palette.mauve, fontSize: 11 }, status: { color: palette.roseDark, backgroundColor: palette.blush, fontWeight: '800', fontSize: 10, alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 }, summary: { flexDirection: 'row', backgroundColor: '#FCE2ED', borderRadius: 19, paddingVertical: 15 }, summaryItem: { flex: 1, alignItems: 'center', gap: 5, paddingHorizontal: 4 }, summaryValue: { color: palette.roseDark, fontSize: 14, fontWeight: '800', textAlign: 'center' }, summaryLabel: { color: palette.mauve, fontSize: 9, fontWeight: '700', textAlign: 'center' }, settings: { marginTop: 11 }, setting: { minHeight: 61, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, settingLabel: { color: palette.plum, fontSize: 13, fontWeight: '800' }, settingDetail: { color: palette.mauve, fontSize: 10, marginTop: 3 }, divider: { height: 1, backgroundColor: palette.border }, logoutButton: { marginTop: 11, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 }, logout: { color: palette.rose, fontSize: 13, fontWeight: '800' }, guest: { gap: 11 }, guestTitle: { color: palette.plum, fontSize: 17, fontWeight: '800' }, guestCopy: { color: palette.mauve, fontSize: 12, lineHeight: 18 },
});
