import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api';
import { formatMoney, type Challenge, type Dashboard } from '@/api/chalosave-api';
import { Pill, PrimaryButton, Screen, SectionTitle, ui } from '@/components/AppUI';
import { palette } from '@/constants/Colors';
import { useSession } from '@/providers/SessionProvider';
const quickActions = [
  { icon: '⌕', label: 'challenges', route: '/explore' }, { icon: '+', label: 'Create', route: '/create-goal' },
  { icon: '◉', label: 'Record\nsavings', route: '/savings' }, { icon: '✦', label: 'nachievements', route: '/profile' },
];

const HomeScreen = () => {
  const router = useRouter(); const { user } = useSession(); const [dashboard, setDashboard] = useState<Dashboard | null>(null); const [featured, setFeatured] = useState<Challenge | null>(null); const [loading, setLoading] = useState(false); const [started, setStarted] = useState(false);
  const load = useCallback(async () => {
    if (!api || !user) { setDashboard(null); setFeatured(null); return; }
    setLoading(true);
    try { const [nextDashboard, list] = await Promise.all([api.dashboard(), api.challenges()]); setDashboard(nextDashboard); setFeatured(list.items.find((item) => item.isFeatured) ?? list.items[0] ?? null); }
    catch (error) { Alert.alert('Could not load your dashboard', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  const startChallenge = async () => {
    if (!user) { router.push('/login'); return; }
    if (!api || !featured) return;
    try { await api.startChallenge(featured._id); setStarted(true); await load(); }
    catch (error) { Alert.alert('Could not start challenge', error instanceof Error ? error.message : 'Please try again.'); }
  };
  const displayName = user?.fullName.split(' ')[0] ?? 'there'; const initials = user?.fullName.slice(0, 1).toUpperCase() ?? 'C';
  return <Screen>
    <View style={styles.hero}>
      <View style={styles.heroTop}><View>
        <Image source={require('@/assets/images/logo.png')} style={{ width: 50, height: 50 }} />
        <Text style={styles.hello}>Good morning, {displayName}</Text>
        <Text style={styles.heroTitle}>Let your goals bloom.</Text>
      </View>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
      </View>
      <Text style={styles.flower}>✿</Text>
    </View>

    <View style={styles.balanceCard}>
      <View>
        <Text style={styles.balanceLabel}>TOTAL REPORTED SAVINGS</Text>
        <Text style={styles.balance}>{dashboard ? formatMoney(dashboard.totalSavingsRecordedMinor, dashboard.currency) : '—'}</Text>
        <Text style={styles.balanceNote}>{user ? 'Savings you have reported.' : 'Sign in to see your savings.'}</Text>
      </View>
      <View style={styles.streak}>
        <Text style={styles.streakIcon}>✦</Text>
        <Text style={styles.streakNumber}>{dashboard?.currentStreak ?? '—'}</Text>
        <Text style={styles.streakLabel}>day streak</Text>
      </View>
    </View>
    <View>
      <SectionTitle title="Your little wins" action={loading ? 'Updating…' : undefined} />
      <View style={styles.stats}>
        <Stat value={String(dashboard?.activeChallenges ?? '—')} label={'Active\nchallenges'} />
        <Stat value={String(dashboard?.completedChallenges ?? '—')} label={'Goals\ncompleted'} />
        <Stat value={String(dashboard?.achievementsEarned ?? '—')} label={'Achievements\nearned'} />
      </View>
    </View>
    <View>
      <SectionTitle title="Featured for you" />
      <View style={[ui.card, styles.featured]}>
        <View style={styles.featuredArt}>
          <Text style={styles.featuredEmoji}>☀</Text>
        </View>
        <View style={styles.featuredContent}><Pill active>{featured?.difficulty ?? 'Challenge'}</Pill>
          <Text style={styles.featuredTitle}>{featured?.title ?? 'Explore challenges'}</Text>
          <Text style={styles.featuredCopy}>{featured?.description ?? 'Choose a challenge that fits your life.'}</Text>
          <View style={styles.challengeMeta}>{featured ? <>
            <Text style={styles.metaText}>{formatMoney(featured.targetAmountMinor, featured.currency)} target</Text>
            <Text style={styles.metaDot}>•</Text>
            <Text style={styles.metaText}>{featured.durationDays} days</Text>
          </> : null}
          </View>
          <PrimaryButton label={!user ? 'Sign in to start' : started ? 'Challenge started ✓' : 'Start challenge'} onPress={startChallenge} compact />
        </View>
      </View>
      {loading ? <ActivityIndicator color={palette.rose} style={styles.loading} /> : null}</View>
    {/* <View>
      <SectionTitle title="A little help, right now" />
      <View style={styles.actionGrid}>
        {quickActions.map((item) => <Pressable key={item.label} accessibilityRole="button" onPress={() => router.push(item.route as never)} style={({ pressed }) => [styles.actionCard, pressed && styles.pressed]}>
          <Text style={styles.actionIcon}>{item.icon}</Text>
          <Text style={styles.actionText}>{item.label}</Text>
        </Pressable>)}
      </View>
    </View> */}
  </Screen>;
};

const Stat = ({ value, label }: { value: string; label: string }) => <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;

export default HomeScreen;
const styles = StyleSheet.create({
  hero: { marginHorizontal: -20, marginTop: -20, padding: 24, paddingTop: 26, minHeight: 205, backgroundColor: palette.rose, borderBottomLeftRadius: 38, borderBottomRightRadius: 38, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', zIndex: 1 },
  hello: { color: '#FFE8F2', fontSize: 13, fontWeight: '600' },
  heroTitle: { color: palette.white, fontSize: 25, fontWeight: '800', marginTop: 5 },
  avatar: { height: 42, width: 42, borderRadius: 21, backgroundColor: palette.champagne, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FDE4EE' },

  avatarText: { color: palette.plum, fontSize: 16, fontWeight: '800' },
  flower: { position: 'absolute', right: -14, bottom: -42, fontSize: 175, color: palette.white, opacity: 0.2 },
  balanceCard: { marginTop: -43, backgroundColor: palette.surface, borderRadius: 24, padding: 19, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', shadowColor: '#9E4775', shadowOpacity: 0.13, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  balanceLabel: { color: palette.mauve, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  balance: { color: palette.plum, fontSize: 23, fontWeight: '800', marginTop: 5 },
  balanceNote: { color: palette.mauve, fontSize: 11, marginTop: 3 },
  streak: { backgroundColor: palette.softPink, borderRadius: 18, paddingVertical: 9, paddingHorizontal: 13, alignItems: 'center', minWidth: 67 },
  streakIcon: { color: palette.rose, fontSize: 17 },
  streakNumber: { color: palette.plum, fontSize: 18, fontWeight: '800' },
  streakLabel: { color: palette.mauve, fontSize: 9, fontWeight: '700' },
  stats: { flexDirection: 'row', gap: 10, marginTop: 11 },
  stat: { flex: 1, backgroundColor: '#FBE0EB', paddingVertical: 14, paddingHorizontal: 12, borderRadius: 17, minHeight: 79 },
  statValue: { fontSize: 19, color: palette.roseDark, fontWeight: '800' }, statLabel: { color: palette.mauve, fontWeight: '600', fontSize: 10, marginTop: 4, lineHeight: 14 },
  featured: { flexDirection: 'row', gap: 14, marginTop: 11, padding: 13 },
  featuredArt: { width: 86, borderRadius: 16, backgroundColor: palette.champagne, alignItems: 'center', justifyContent: 'center' }, featuredEmoji: { fontSize: 39, color: palette.roseDark },
  featuredContent: { flex: 1, gap: 7 },
  featuredTitle: { fontSize: 18, color: palette.plum, fontWeight: '800', marginTop: 1 },
  featuredCopy: { color: palette.mauve, fontSize: 11, lineHeight: 15 },
  challengeMeta: { flexDirection: 'row', gap: 6 },
  metaText: { color: palette.mauve, fontSize: 10, fontWeight: '700' },
  metaDot: { color: palette.blush }, loading: { marginTop: 12 },
  actionGrid: { 
    flexDirection: 'row',
   overflow:'scroll',
     gap: 10, 
     marginTop: 11 ,
     

    },
  actionCard: {
    //  backgroundColor: palette.surface, 
    backgroundColor:'red',
     width: '20.5%',
      minHeight: 50, 
      borderRadius: 18,
       padding: 14, justifyContent: 'space-between' },
  actionIcon: { color: palette.rose, fontSize: 22, fontWeight: '700' },
  actionText: { color: palette.plum, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
});
