import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { palette } from '@/constants/Colors';

export function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function PageTitle({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return <View style={styles.titleRow}><View style={styles.titleCopy}>{eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}<Text style={styles.pageTitle}>{title}</Text></View>{action}</View>;
}

export function SectionTitle({ title, action }: { title: string; action?: string }) {
  return <View style={styles.sectionTitle}><Text style={styles.sectionHeading}>{title}</Text>{action ? <Text style={styles.action}>{action}</Text> : null}</View>;
}

export function Pill({ children, active = false }: { children: ReactNode; active?: boolean }) {
  return <View style={[styles.pill, active && styles.pillActive]}><Text style={[styles.pillText, active && styles.pillTextActive]}>{children}</Text></View>;
}

export function PrimaryButton({ label, onPress, compact = false }: { label: string; onPress: () => void; compact?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, compact && styles.buttonCompact, pressed && styles.buttonPressed]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
}

export function ProgressBar({ value, color = palette.rose }: { value: number; color?: string }) {
  return <View style={styles.progressTrack}><View style={[styles.progressValue, { width: `${Math.min(Math.max(value, 0), 100)}%`, backgroundColor: color }]} /></View>;
}

export const ui = StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: 22, padding: 18, borderWidth: 1, borderColor: 'rgba(240,223,232,0.72)', shadowColor: '#9E4775', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 7 }, elevation: 2 },
  muted: { color: palette.mauve }, plum: { color: palette.plum }, rose: { color: palette.rose },
});

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.softPink }, screen: { flex: 1, backgroundColor: palette.softPink }, content: { padding: 20, paddingBottom: 32, gap: 22 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, titleCopy: { gap: 3 },
  eyebrow: { color: palette.rose, textTransform: 'uppercase', fontWeight: '800', fontSize: 11, letterSpacing: 1.2 }, pageTitle: { fontSize: 29, fontWeight: '800', letterSpacing: -0.7, color: palette.plum },
  sectionTitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, sectionHeading: { fontSize: 18, fontWeight: '800', color: palette.plum, letterSpacing: -0.25 }, action: { color: palette.rose, fontWeight: '700', fontSize: 13 },
  pill: { alignSelf: 'flex-start', backgroundColor: palette.softPink, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6 }, pillActive: { backgroundColor: palette.blush }, pillText: { color: palette.mauve, fontSize: 12, fontWeight: '700' }, pillTextActive: { color: palette.roseDark },
  button: { minHeight: 50, borderRadius: 16, backgroundColor: palette.rose, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20, shadowColor: palette.roseDark, shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 3 }, buttonCompact: { minHeight: 42, borderRadius: 14 }, buttonPressed: { transform: [{ scale: 0.98 }], opacity: 0.9 }, buttonText: { color: palette.white, fontSize: 14, fontWeight: '800' },
  progressTrack: { height: 8, backgroundColor: '#F5E1EB', borderRadius: 99, overflow: 'hidden' }, progressValue: { height: '100%', borderRadius: 99 },
});
