import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Animated, Easing, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/api';
import { formatMoney, type Dashboard, type Progress, type SavingsEntry, type UserChallenge } from '@/api/chalosave-api';
import { PageTitle, Pill, PrimaryButton, ProgressBar, SectionTitle, ui } from '@/components/AppUI';
import { palette } from '@/constants/Colors';
import { useSession } from '@/providers/SessionProvider';
const DAY_MS = 24 * 60 * 60 * 1000;
const FOCUS_REFRESH_COOLDOWN_MS = 30_000;
const COIN_SIZE = 28;
const SPARK_SIZE = 14;
const SPARK_COUNT = 7;
const BURST_SIZE = 56;

type SavingsDay = {
  day: number;
  amountMinor: number;
  savedAt: string;
  saved: boolean;
};

type ChallengeProgress = { userChallenge: UserChallenge; progress: Progress };
type SavingsListRow =
  | { type: 'challenge'; key: string; challenge: ChallengeProgress }
  | { type: 'days'; key: string; challenge: ChallengeProgress; days: SavingsDay[] }
  | { type: 'loading'; key: string };

type NativeView = ComponentRef<typeof View>;
type MeasuredRect = { x: number; y: number; width: number; height: number };
type SparkParticle = {
  x: Animated.Value;
  y: Animated.Value;
  scale: Animated.Value;
  opacity: Animated.Value;
  rotation: Animated.Value;
};
type InFlightLoad = { userId: string; promise: Promise<void> };

const createIdempotencyKey = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => {
  const value = Math.floor(Math.random() * 16);
  return (letter === 'x' ? value : (value & 3) | 8).toString(16);
});

function measure(view: NativeView): Promise<MeasuredRect> {
  return new Promise((resolve) => {
    view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

function moneyRequestValue(amountMinor: number) {
  return `${Math.floor(amountMinor / 100)}.${String(amountMinor % 100).padStart(2, '0')}`;
}

function createSavingsDays(challenge: UserChallenge, entries: SavingsEntry[]): SavingsDay[] {
  const days = challenge.durationDays;
  const totalWeight = (days * (days + 1)) / 2;
  const progressiveTarget = challenge.targetAmountMinor - days;
  const wholeAmountPerWeight = Math.floor(progressiveTarget / totalWeight);
  const remainingTarget = progressiveTarget % totalWeight;
  const start = new Date(challenge.startDate);
  const startOfFirstDay = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const savedByDate = new Map<string, number>();

  for (const entry of entries) {
    if (entry.status !== 'ACTIVE') continue;
    const date = new Date(entry.savedAt).toISOString().slice(0, 10);
    savedByDate.set(date, (savedByDate.get(date) ?? 0) + entry.amountMinor);
  }

  let cumulativeWeight = 0;
  let previouslyAllocated = 0;

  return Array.from({ length: days }, (_, index) => {
    cumulativeWeight += index + 1;
    const allocatedExtra = index === days - 1
      ? progressiveTarget
      : wholeAmountPerWeight * cumulativeWeight
        + Math.floor((remainingTarget * cumulativeWeight) / totalWeight);
    const amountMinor = 1 + allocatedExtra - previouslyAllocated;
    previouslyAllocated = allocatedExtra;

    const date = new Date(startOfFirstDay + index * DAY_MS);
    const savedAt = date.toISOString();
    const dateKey = savedAt.slice(0, 10);

    return {
      day: index + 1,
      amountMinor,
      savedAt,
      saved: amountMinor > 0 && (savedByDate.get(dateKey) ?? 0) >= amountMinor,
    };
  });
}

function SavingsSkeleton() {
  return (
    <View style={styles.skeletonStack}>
      {[0, 1, 2].map((index) => (
        <View key={index} style={[ui.card, styles.skeletonChallenge]}>
          <View style={styles.skeletonTitle} />
          <View style={styles.skeletonBadge} />
          <View style={styles.skeletonProgress} />
          <View style={styles.skeletonMeta} />
        </View>
      ))}
      <View style={styles.skeletonGrid}>
        {Array.from({ length: 10 }, (_, index) => <View key={index} style={styles.skeletonDay} />)}
      </View>
    </View>
  );
}

function DayGridSkeleton() {
  return (
    <View style={styles.dayRow}>
      {Array.from({ length: 5 }, (_, index) => (
        <View key={index} style={styles.dayWrapper}>
          <View style={[styles.dayBox, styles.skeletonDayBox]} />
        </View>
      ))}
    </View>
  );
}

const SavingsScreen = () => {
  const { user } = useSession();
  const { refresh: refreshParam } = useLocalSearchParams<{ refresh?: string }>();
  const [challenges, setChallenges] = useState<ChallengeProgress[]>([]);
  const [expandedChallengeId, setExpandedChallengeId] = useState<string | null>(null);
  const [entriesByChallenge, setEntriesByChallenge] = useState<Record<string, SavingsEntry[]>>({});
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [savingDay, setSavingDay] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const rootRef = useRef<NativeView>(null);
  const bankRef = useRef<NativeView>(null);
  const dayRefs = useRef(new Map<string, NativeView>());
  const pendingKeys = useRef(new Map<string, string>());
  const entriesGeneration = useRef(0);
  const entryRequests = useRef(new Set<string>());
  const inFlightLoad = useRef<InFlightLoad | null>(null);
  const lastLoad = useRef<{ userId: string; completedAt: number } | null>(null);
  const forceRefreshAfterLoad = useRef(false);
  const loadRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
  const consumedRefreshParam = useRef<string | null>(null);
  const coinX = useRef(new Animated.Value(0)).current;
  const coinY = useRef(new Animated.Value(0)).current;
  const coinScale = useRef(new Animated.Value(1)).current;
  const coinOpacity = useRef(new Animated.Value(1)).current;
  const coinRotation = useRef(new Animated.Value(0)).current;
  const burstX = useRef(new Animated.Value(0)).current;
  const burstY = useRef(new Animated.Value(0)).current;
  const burstScale = useRef(new Animated.Value(0)).current;
  const burstOpacity = useRef(new Animated.Value(0)).current;
  const [sparkParticles] = useState<SparkParticle[]>(() => Array.from({ length: SPARK_COUNT }, () => ({
    x: new Animated.Value(0),
    y: new Animated.Value(0),
    scale: new Animated.Value(0),
    opacity: new Animated.Value(0),
    rotation: new Animated.Value(0),
  })));
  const bankScale = useRef(new Animated.Value(1)).current;
  const [coinVisible, setCoinVisible] = useState(false);

  const loadChallengeEntries = useCallback(async (challengeId: string) => {
    if (!api || entriesByChallenge[challengeId] !== undefined) return;
    const generation = entriesGeneration.current;
    const requestKey = `${generation}:${challengeId}`;
    if (entryRequests.current.has(requestKey)) return;
    entryRequests.current.add(requestKey);

    try {
      const savings = await api.challengeSavings(challengeId);
      if (generation === entriesGeneration.current) {
        setEntriesByChallenge((current) => ({ ...current, [challengeId]: savings }));
      }
    } catch (error) {
      Alert.alert('Could not load challenge savings', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      entryRequests.current.delete(requestKey);
    }
  }, [entriesByChallenge]);

  const load = useCallback((force = false): Promise<void> => {
    const client = api;
    if (!client || !user) {
      entriesGeneration.current += 1;
      inFlightLoad.current = null;
      forceRefreshAfterLoad.current = false;
      setChallenges([]);
      setExpandedChallengeId(null);
      setEntriesByChallenge({});
      setDashboard(null);
      setLoading(false);
      return Promise.resolve();
    }

    const userId = user._id;
    if (inFlightLoad.current?.userId === userId) {
      if (force) forceRefreshAfterLoad.current = true;
      return inFlightLoad.current.promise;
    }
    if (!force && lastLoad.current?.userId === userId
      && Date.now() - lastLoad.current.completedAt < FOCUS_REFRESH_COOLDOWN_MS) {
      return Promise.resolve();
    }

    const generation = ++entriesGeneration.current;
    entryRequests.current.clear();
    setLoading(true);
    const request = (async () => {
      try {
        const [firstPage, home] = await Promise.all([
          client.myChallenges('?page=1&limit=100'),
          client.dashboard(),
        ]);
        const laterPages = await Promise.all(
          Array.from({ length: Math.max(0, firstPage.meta.pages - 1) }, (_, index) =>
            client.myChallenges(`?page=${index + 2}&limit=100`)),
        );
        if (generation !== entriesGeneration.current) return;

        const allChallenges = [firstPage, ...laterPages].flatMap((page) => page.items);
        const initiallyExpanded = allChallenges.find((item) => item.progress.status === 'ACTIVE') ?? allChallenges[0];

        setChallenges(allChallenges);
        setExpandedChallengeId(initiallyExpanded?.userChallenge._id ?? null);
        setEntriesByChallenge({});
        setDashboard(home);

        if (initiallyExpanded) {
          const challengeId = initiallyExpanded.userChallenge._id;
          const requestKey = `${generation}:${challengeId}`;
          entryRequests.current.add(requestKey);
          try {
            const savings = await client.challengeSavings(challengeId);
            if (generation === entriesGeneration.current) {
              setEntriesByChallenge((current) => ({ ...current, [challengeId]: savings }));
            }
          } catch (error) {
            if (generation === entriesGeneration.current) {
              Alert.alert('Could not load challenge savings', error instanceof Error ? error.message : 'Please try again.');
            }
          } finally {
            entryRequests.current.delete(requestKey);
          }
        }
      } catch (error) {
        if (generation === entriesGeneration.current) {
          Alert.alert('Could not load your challenges', error instanceof Error ? error.message : 'Please try again.');
        }
      } finally {
        if (generation === entriesGeneration.current) {
          setLoading(false);
          lastLoad.current = { userId, completedAt: Date.now() };
        }
      }
    })();
    inFlightLoad.current = { userId, promise: request };
    void request.then(() => {
      if (inFlightLoad.current?.promise === request) inFlightLoad.current = null;
      if (forceRefreshAfterLoad.current) {
        forceRefreshAfterLoad.current = false;
        setTimeout(() => { void loadRef.current(true); }, 0);
      }
    });
    return request;
  }, [user]);
  loadRef.current = load;

  useFocusEffect(useCallback(() => {
    const force = refreshParam !== undefined && consumedRefreshParam.current !== refreshParam;
    if (force) consumedRefreshParam.current = refreshParam;
    void load(force);
  }, [load, refreshParam]));

  const rows = useMemo<SavingsListRow[]>(() => {
    const result: SavingsListRow[] = [];
    for (const challenge of challenges) {
      const challengeId = challenge.userChallenge._id;
      result.push({ type: 'challenge', key: `challenge:${challengeId}`, challenge });
      if (expandedChallengeId !== challengeId) continue;

      const entries = entriesByChallenge[challengeId];
      if (entries === undefined) {
        result.push({ type: 'loading', key: `loading:${challengeId}` });
        continue;
      }

      const days = createSavingsDays(challenge.userChallenge, entries);
      for (let index = 0; index < days.length; index += 5) {
        const group = days.slice(index, index + 5);
        result.push({
          type: 'days',
          key: `days:${challengeId}:${group[0].day}`,
          challenge,
          days: group,
        });
      }
    }
    return result;
  }, [challenges, entriesByChallenge, expandedChallengeId]);

  const bankChallenge = challenges.find((item) => item.userChallenge._id === expandedChallengeId)
    ?? challenges.find((item) => item.progress.status === 'ACTIVE')
    ?? challenges[0];

  const animateCoinToBank = useCallback(async (challengeId: string, day: SavingsDay) => {
    const root = rootRef.current;
    const source = dayRefs.current.get(`${challengeId}:${day.day}`);
    const bank = bankRef.current;
    if (!root || !source || !bank) return;

    const [rootRect, sourceRect, bankRect] = await Promise.all([measure(root), measure(source), measure(bank)]);
    const startX = sourceRect.x + sourceRect.width / 2 - rootRect.x - COIN_SIZE / 2;
    const startY = sourceRect.y + sourceRect.height / 2 - rootRect.y - COIN_SIZE / 2;
    const endX = bankRect.x + bankRect.width / 2 - rootRect.x - COIN_SIZE / 2;
    const endY = bankRect.y + bankRect.height / 2 - rootRect.y - COIN_SIZE / 2;
    const sourceCenterX = startX + COIN_SIZE / 2;
    const sourceCenterY = startY + COIN_SIZE / 2;
    const bankCenterX = endX + COIN_SIZE / 2;
    const bankCenterY = endY + COIN_SIZE / 2;

    coinX.setValue(startX);
    coinY.setValue(startY);
    coinScale.setValue(1);
    coinOpacity.setValue(1);
    coinRotation.setValue(0);
    burstX.setValue(sourceCenterX - BURST_SIZE / 2);
    burstY.setValue(sourceCenterY - BURST_SIZE / 2);
    burstScale.setValue(0.25);
    burstOpacity.setValue(0.95);

    const sparkAnimations = sparkParticles.map((particle, index) => {
      const angle = (index / SPARK_COUNT) * Math.PI * 2;
      const burstXPosition = sourceCenterX + Math.cos(angle) * 27 - SPARK_SIZE / 2;
      const burstYPosition = sourceCenterY + Math.sin(angle) * 27 - SPARK_SIZE / 2;
      const landingX = bankCenterX + Math.cos(angle) * 15 - SPARK_SIZE / 2;
      const landingY = bankCenterY + Math.sin(angle) * 15 - SPARK_SIZE / 2;

      particle.x.setValue(sourceCenterX - SPARK_SIZE / 2);
      particle.y.setValue(sourceCenterY - SPARK_SIZE / 2);
      particle.scale.setValue(0.2);
      particle.opacity.setValue(1);
      particle.rotation.setValue(0);

      return Animated.sequence([
        Animated.delay(index * 22),
        Animated.sequence([
          Animated.parallel([
            Animated.timing(particle.x, { toValue: burstXPosition, duration: 130, useNativeDriver: true }),
            Animated.timing(particle.y, { toValue: burstYPosition, duration: 130, useNativeDriver: true }),
            Animated.timing(particle.scale, { toValue: 1.25, duration: 130, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(particle.x, { toValue: landingX, duration: 510, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
            Animated.timing(particle.y, { toValue: landingY, duration: 510, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
            Animated.timing(particle.scale, { toValue: 0.15, duration: 510, useNativeDriver: true }),
            Animated.timing(particle.opacity, { toValue: 0, duration: 510, useNativeDriver: true }),
            Animated.timing(particle.rotation, { toValue: 1, duration: 510, useNativeDriver: true }),
          ]),
        ]),
      ]);
    });

    setCoinVisible(true);

    await new Promise<void>((resolve) => {
      Animated.parallel([
        Animated.timing(coinX, {
          toValue: endX,
          duration: 720,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(coinY, {
            toValue: Math.min(startY, endY) - 64,
            duration: 300,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(coinY, {
            toValue: endY,
            duration: 420,
            easing: Easing.in(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(coinScale, { toValue: 0.35, duration: 720, useNativeDriver: true }),
        Animated.timing(coinRotation, { toValue: 1, duration: 720, useNativeDriver: true }),
        Animated.sequence([
          Animated.delay(570),
          Animated.timing(coinOpacity, { toValue: 0, duration: 150, useNativeDriver: true }),
        ]),
        Animated.timing(burstScale, { toValue: 2.4, duration: 390, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(burstOpacity, { toValue: 0, duration: 390, useNativeDriver: true }),
        ...sparkAnimations,
      ]).start(() => {
        setCoinVisible(false);
        resolve();
      });
    });

    Animated.sequence([
      Animated.spring(bankScale, { toValue: 1.16, speed: 24, bounciness: 12, useNativeDriver: true }),
      Animated.spring(bankScale, { toValue: 1, speed: 18, bounciness: 7, useNativeDriver: true }),
    ]).start();
  }, [bankScale, burstOpacity, burstScale, burstX, burstY, coinOpacity, coinRotation, coinScale, coinX, coinY, sparkParticles]);

  const saveDay = (challenge: ChallengeProgress, day: SavingsDay) => {
    const challengeId = challenge.userChallenge._id;
    if (!api || day.saved || savingDay !== null) return;
    if (day.amountMinor <= 0) {
      Alert.alert('This day has no amount assigned', 'Choose a higher target or a shorter challenge to give every day a positive saving amount.');
      return;
    }
    if (challenge.progress.status !== 'ACTIVE') {
      Alert.alert('Challenge unavailable', 'Only an active challenge can record a saving.');
      return;
    }

    const dayKey = `${challengeId}:${day.day}`;
    const key = pendingKeys.current.get(dayKey) ?? createIdempotencyKey();
    pendingKeys.current.set(dayKey, key);
    setSavingDay(dayKey);

    void (async () => {
      try {
        const result = await api.recordSavings({
          userChallengeId: challengeId,
          amount: moneyRequestValue(day.amountMinor),
          savedAt: day.savedAt,
        }, key);
        await animateCoinToBank(challengeId, day);
        setChallenges((current) => current.map((item) => item.userChallenge._id === challengeId
          ? { ...item, progress: result.progress }
          : item));
        setEntriesByChallenge((current) => {
          const entries = current[challengeId] ?? [];
          return {
            ...current,
            [challengeId]: entries.some((entry) => entry._id === result.entry._id)
              ? entries
              : [...entries, result.entry],
          };
        });
        pendingKeys.current.delete(dayKey);
      } catch (error) {
        Alert.alert('Could not save this day', `${error instanceof Error ? error.message : 'Please try again.'} Your retry will not record the same saving twice.`);
      } finally {
        setSavingDay(null);
      }
    })();
  };

  const confirmSave = (challenge: ChallengeProgress, day: SavingsDay) => {
    if (day.saved || savingDay !== null) return;
    if (!user) {
      router.push('/login');
      return;
    }
    Alert.alert(
      'Save this amount?',
      `Day ${day.day}: ${formatMoney(day.amountMinor, challenge.userChallenge.currency)}. This records money you saved independently.`,
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Save amount', onPress: () => saveDay(challenge, day) },
      ],
    );
  };

  const loadChallenge = (challengeId: string) => {
    if (expandedChallengeId === challengeId) {
      setExpandedChallengeId(null);
      return;
    }
    setExpandedChallengeId(challengeId);
    void loadChallengeEntries(challengeId);
  };

  const renderDay = (challenge: ChallengeProgress, day: SavingsDay) => {
    const challengeId = challenge.userChallenge._id;
    const dayKey = `${challengeId}:${day.day}`;
    const isSaving = savingDay === dayKey;
    const disabled = day.saved || savingDay !== null || challenge.progress.status !== 'ACTIVE';

    return (
      <View
        key={dayKey}
        ref={(view) => {
          if (view) dayRefs.current.set(dayKey, view);
          else dayRefs.current.delete(dayKey);
        }}
        collapsable={false}
        style={styles.dayWrapper}
      >
        <Pressable
          accessibilityLabel={`Day ${day.day}, ${formatMoney(day.amountMinor, challenge.userChallenge.currency)}, ${day.saved ? 'saved' : 'not saved'}`}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => confirmSave(challenge, day)}
          style={({ pressed }) => [
            styles.dayBox,
            day.saved && styles.savedDayBox,
            pressed && styles.dayPressed,
          ]}
        >
          <Text style={styles.dayLabel}>DAY {day.day}</Text>
          {isSaving ? (
            <View style={styles.savingDayPlaceholder}>
              <View style={styles.skeletonSavingAmount} />
            </View>
          ) : (
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.dayAmount, day.saved && styles.savedDayAmount]}>
              {formatMoney(day.amountMinor, challenge.userChallenge.currency)}
            </Text>
          )}
          {day.saved ? <Text style={styles.checkmark}>✓</Text> : null}
        </Pressable>
      </View>
    );
  };

  const listEmpty = !loading ? (
    !user ? (
      <View style={[ui.card, styles.empty]}>
        <Text style={styles.emptyTitle}>Keep your savings in one place</Text>
        <Text style={styles.emptyCopy}>Sign in to create a challenge and follow your progress.</Text>
        <PrimaryButton label="Sign in" onPress={() => router.push('/login')} compact />
      </View>
    ) : (
      <View style={[ui.card, styles.empty]}>
        <Text style={styles.emptyTitle}>No challenges yet</Text>
        <Text style={styles.emptyCopy}>Create a challenge to get a personal day-by-day savings plan.</Text>
        <PrimaryButton label="Create a personal challenge" onPress={() => router.push('/create-goal')} compact />
        <PrimaryButton label="Explore challenges" onPress={() => router.push('/explore')} compact />
      </View>
    )
  ) : <SavingsSkeleton />;

  return (
    <View ref={rootRef} collapsable={false} style={styles.root}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.topContent}>
          <PageTitle eyebrow="Your savings space" title="My savings" />
          {bankChallenge ? (
            <View style={[ui.card, styles.bankCard]}>
              <View ref={bankRef} collapsable={false} style={styles.piggy}>
                <Animated.View style={{ transform: [{ scale: bankScale }] }}>
                  <Text style={styles.piggyEmoji}>🐷</Text>
                </Animated.View>
              </View>
              <View style={styles.bankCopy}>
                <Text numberOfLines={1} style={styles.bankLabel}>PIGGY BANK · {bankChallenge.userChallenge.title}</Text>
                <Text style={styles.bankAmount}>{formatMoney(bankChallenge.progress.totalSavedMinor, bankChallenge.progress.currency)}</Text>
                <Text style={styles.bankTarget}>of {formatMoney(bankChallenge.progress.targetAmountMinor, bankChallenge.progress.currency)}</Text>
              </View>
            </View>
          ) : loading ? (
            <View style={[ui.card, styles.bankCard]}>
              <View style={[styles.piggy, styles.skeletonShape]} />
              <View style={styles.bankCopy}>
                <View style={styles.skeletonBankLabel} />
                <View style={styles.skeletonBankAmount} />
                <View style={styles.skeletonBankTarget} />
              </View>
            </View>
          ) : null}
          {user && challenges.length > 0 ? <SectionTitle title="Your challenges" /> : null}
        </View>
        <FlatList
          contentContainerStyle={styles.listContent}
          data={rows}
          keyExtractor={(item) => item.key}
          ListFooterComponent={
            <View style={styles.disclaimer}>
              <Text style={styles.disclaimerTitle}>A gentle reminder</Text>
              <Text style={styles.disclaimerText}>{dashboard?.disclaimer ?? 'ChaloSave only tracks the amounts you tell us you have saved. Your money remains with you.'}</Text>
            </View>
          }
          renderItem={({ item }) => (
            item.type === 'challenge' ? (
              <Pressable
                accessibilityLabel={`${item.challenge.userChallenge.title}, ${item.challenge.progress.status.toLowerCase()}, ${expandedChallengeId === item.challenge.userChallenge._id ? 'expanded' : 'collapsed'}`}
                accessibilityRole="button"
                accessibilityState={{ expanded: expandedChallengeId === item.challenge.userChallenge._id }}
                onPress={() => loadChallenge(item.challenge.userChallenge._id)}
                style={({ pressed }) => [ui.card, styles.challengeCard, pressed && styles.dayPressed]}
              >
                <View style={styles.challengeTop}>
                  <View style={styles.challengeCopy}>
                    <Text style={styles.challengeTitle}>{item.challenge.userChallenge.title}</Text>
                    <Pill active={item.challenge.progress.status === 'ACTIVE'}>
                      {item.challenge.progress.status.toLowerCase()}
                    </Pill>
                  </View>
                  <Text style={styles.expandIcon}>
                    {expandedChallengeId === item.challenge.userChallenge._id ? '^' : 'v'}
                  </Text>
                </View>
                <ProgressBar value={item.challenge.progress.percentage} />
                <View style={styles.challengeMeta}>
                  <Text style={styles.challengeMetaText}>
                    {formatMoney(item.challenge.progress.totalSavedMinor, item.challenge.progress.currency)} saved
                  </Text>
                  <Text style={styles.challengeMetaText}>
                    {formatMoney(item.challenge.progress.targetAmountMinor, item.challenge.progress.currency)} target · {item.challenge.progress.daysRemaining} days left
                  </Text>
                </View>
              </Pressable>
            ) : item.type === 'loading' ? (
              <DayGridSkeleton />
            ) : (
              <View style={styles.dayRow}>
                {item.days.map((day) => renderDay(item.challenge, day))}
              </View>
            )
          )}
          ListEmptyComponent={listEmpty}
          style={styles.challengeList}
        />
      </SafeAreaView>
      {coinVisible ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.burstRing,
              {
                opacity: burstOpacity,
                transform: [{ translateX: burstX }, { translateY: burstY }, { scale: burstScale }],
              },
            ]}
          />
          {sparkParticles.map((particle, index) => (
            <Animated.View
              key={index}
              pointerEvents="none"
              style={[
                styles.spark,
                {
                  opacity: particle.opacity,
                  transform: [
                    { translateX: particle.x },
                    { translateY: particle.y },
                    { scale: particle.scale },
                    { rotate: particle.rotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '240deg'] }) },
                  ],
                },
              ]}
            >
              <Text style={styles.sparkGlyph}>✦</Text>
            </Animated.View>
          ))}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.flyingCoin,
              {
                opacity: coinOpacity,
                transform: [
                  { translateX: coinX },
                  { translateY: coinY },
                  { scale: coinScale },
                  { rotate: coinRotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '540deg'] }) },
                ],
              },
            ]}
          >
            <Text style={styles.coinText}>K</Text>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
};

export default SavingsScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.softPink },
  safeArea: { flex: 1 },
  topContent: { paddingHorizontal: 20, paddingTop: 20, gap: 16 },
  challengeList: { flex: 1 },
  listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32, gap: 10 },
  empty: { gap: 10 },
  emptyTitle: { color: palette.plum, fontWeight: '800', fontSize: 16 },
  emptyCopy: { color: palette.mauve, fontSize: 12, lineHeight: 17 },
  bankCard: { flexDirection: 'row', alignItems: 'center', gap: 15, backgroundColor: palette.softPink },
  piggy: { width: 64, height: 64, borderRadius: 32, backgroundColor: palette.blush, alignItems: 'center', justifyContent: 'center' },
  piggyEmoji: { fontSize: 39 },
  bankCopy: { flex: 1, gap: 3 },
  bankLabel: { color: palette.mauve, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  bankAmount: { color: palette.plum, fontSize: 22, fontWeight: '800' },
  bankTarget: { color: palette.mauve, fontSize: 11, fontWeight: '600' },
  skeletonShape: { backgroundColor: '#F4E6ED' },
  skeletonBankLabel: { width: '72%', height: 9, borderRadius: 5, backgroundColor: '#F4E6ED', marginBottom: 5 },
  skeletonBankAmount: { width: '52%', height: 19, borderRadius: 7, backgroundColor: '#F4E6ED', marginBottom: 5 },
  skeletonBankTarget: { width: '40%', height: 9, borderRadius: 5, backgroundColor: '#F4E6ED' },
  skeletonStack: { gap: 10 },
  skeletonChallenge: { minHeight: 102, gap: 11 },
  skeletonTitle: { width: '56%', height: 14, borderRadius: 7, backgroundColor: '#F4E6ED' },
  skeletonBadge: { width: 62, height: 18, borderRadius: 9, backgroundColor: '#F4E6ED' },
  skeletonProgress: { width: '100%', height: 8, borderRadius: 4, backgroundColor: '#F4E6ED' },
  skeletonMeta: { width: '82%', height: 9, borderRadius: 5, backgroundColor: '#F4E6ED' },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  skeletonDay: { width: '18%', height: 67, borderRadius: 12, backgroundColor: '#F4E6ED' },
  skeletonDayBox: { width: '100%', minHeight: 67, backgroundColor: '#F4E6ED' },
  challengeCard: { gap: 11, padding: 15 },
  challengeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  challengeCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  challengeTitle: { flexShrink: 1, color: palette.plum, fontSize: 15, fontWeight: '800' },
  expandIcon: { color: palette.roseDark, fontSize: 24, fontWeight: '700', paddingHorizontal: 4 },
  challengeMeta: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  challengeMetaText: { color: palette.mauve, fontSize: 10, fontWeight: '700' },
  burstRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BURST_SIZE,
    height: BURST_SIZE,
    borderRadius: BURST_SIZE / 2,
    borderWidth: 3,
    borderColor: '#FFC84D',
    backgroundColor: 'rgba(255, 214, 102, 0.22)',
    zIndex: 19,
    elevation: 19,
  },
  spark: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: SPARK_SIZE,
    height: SPARK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 21,
    elevation: 21,
  },
  sparkGlyph: { color: '#FFB82E', fontSize: 13, fontWeight: '900', textShadowColor: '#FFF2B9', textShadowRadius: 5 },
  dayRow: { flexDirection: 'row', justifyContent: 'flex-start', gap: 7 },
  dayWrapper: { width: '18%' },
  dayBox: {
    minHeight: 67,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.blush,
    backgroundColor: palette.surface,
    paddingVertical: 7,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  savingDayPlaceholder: { width: 42, height: 14, borderRadius: 7, backgroundColor: '#F4E6ED' },
  skeletonSavingAmount: { width: '100%', height: '100%', borderRadius: 7, backgroundColor: '#F4E6ED' },
  savedDayBox: { borderColor: palette.green, backgroundColor: '#EAF6F0' },
  dayPressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  dayLabel: { color: palette.mauve, fontSize: 8, fontWeight: '700' },
  dayAmount: { color: palette.roseDark, fontSize: 10, fontWeight: '800' },
  savedDayAmount: { color: palette.green },
  checkmark: { position: 'absolute', top: 3, right: 5, color: palette.green, fontSize: 10, fontWeight: '900' },
  disclaimer: { borderLeftWidth: 3, borderLeftColor: palette.blush, paddingLeft: 13, gap: 4 },
  disclaimerTitle: { color: palette.plum, fontWeight: '800', fontSize: 12 },
  disclaimerText: { color: palette.mauve, fontSize: 11, lineHeight: 16 },
  flyingCoin: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: COIN_SIZE,
    height: COIN_SIZE,
    borderRadius: COIN_SIZE / 2,
    borderWidth: 2,
    borderColor: '#E6AC33',
    backgroundColor: '#FFD76A',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    elevation: 20,
  },
  coinText: { color: '#9C6412', fontSize: 14, fontWeight: '900' },
});
