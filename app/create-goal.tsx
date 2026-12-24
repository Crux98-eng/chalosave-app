import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { api, apiConfigurationError } from '@/api';
import type { ChallengeRules, CreatePersonalGoalRequest, UserChallenge } from '@/api/chalosave-api';
import { PageTitle, PrimaryButton, Screen, ui } from '@/components/AppUI';
import { palette } from '@/constants/Colors';
import { useSession } from '@/providers/SessionProvider';

const schedules: ChallengeRules['schedule'][] = ['FLEXIBLE', 'DAILY', 'WEEKLY', 'MONTHLY'];

const CreateGoalScreen = () => {
  const { user } = useSession();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [duration, setDuration] = useState('30');
  const [schedule, setSchedule] = useState<ChallengeRules['schedule']>('FLEXIBLE');
  const [allowPause, setAllowPause] = useState(true);
  const [saving, setSaving] = useState(false);
  const [createdGoal, setCreatedGoal] = useState<UserChallenge | null>(null);

  const createGoal = async () => {
    if (!user) {
      router.push('/login');
      return;
    }
    if (!api) {
      Alert.alert('API unavailable', apiConfigurationError);
      return;
    }
    if (saving) return;

    const goalTitle = title.trim();
    const amount = targetAmount.trim();
    const durationDays = Number(duration);
    if (goalTitle.length < 3 || goalTitle.length > 120) {
      Alert.alert('Check your title', 'Use between 3 and 120 characters.');
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      Alert.alert('Check your target', 'Enter a positive amount with up to two decimal places.');
      return;
    }
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
      Alert.alert('Check the duration', 'Choose a whole number of days from 1 to 3650.');
      return;
    }
    if (!Number.isSafeInteger(Math.round(Number(amount) * 100)) || Math.round(Number(amount) * 100) < durationDays) {
      Alert.alert('Target is too small', 'Choose a target that can be split into a positive amount for every day.');
      return;
    }

    const body: CreatePersonalGoalRequest = {
      title: goalTitle,
      targetAmount: amount,
      durationDays,
      rules: { schedule, allowPause },
      ...(description.trim() ? { description: description.trim() } : {}),
    };

    setSaving(true);
    try {
      const result = await api.createPersonalGoal(body);
      setCreatedGoal(result.userChallenge);
    } catch (error) {
      Alert.alert('Could not create challenge', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <PageTitle eyebrow="Make it your own" title="Create a challenge" />
      {createdGoal ? (
        <View style={[ui.card, styles.card]}>
          <Text style={styles.successTitle}>Your challenge is ready</Text>
          <Text style={styles.goalTitle}>{createdGoal.title}</Text>
          <Text style={styles.helper}>You can find it in My Savings and start recording what you save.</Text>
          <PrimaryButton
            label="View my savings"
            onPress={() => router.replace({ pathname: '/(tabs)/savings', params: { refresh: String(Date.now()) } })}
          />
        </View>
      ) : !user ? (
        <View style={[ui.card, styles.card]}>
          <Text style={styles.goalTitle}>Sign in to create a personal challenge</Text>
          <Text style={styles.helper}>Set a target and a timeframe that work for you.</Text>
          <PrimaryButton label="Sign in" onPress={() => router.push('/login')} />
        </View>
      ) : (
        <View style={[ui.card, styles.card]}>
          <Text style={styles.label}>Challenge name</Text>
          <TextInput
            accessibilityLabel="Challenge name"
            autoCapitalize="sentences"
            maxLength={120}
            onChangeText={setTitle}
            placeholder="e.g. Build an emergency fund"
            placeholderTextColor={palette.mauve}
            style={styles.input}
            value={title}
          />

          <Text style={styles.label}>Description (optional)</Text>
          <TextInput
            accessibilityLabel="Challenge description"
            maxLength={2000}
            multiline
            onChangeText={setDescription}
            placeholder="What are you saving for?"
            placeholderTextColor={palette.mauve}
            style={[styles.input, styles.descriptionInput]}
            value={description}
          />

          <Text style={styles.label}>Target amount (ZMW)</Text>
          <TextInput
            accessibilityLabel="Target amount in Kwacha"
            keyboardType="decimal-pad"
            onChangeText={setTargetAmount}
            placeholder="100.00"
            placeholderTextColor={palette.mauve}
            style={styles.input}
            value={targetAmount}
          />

          <Text style={styles.label}>Duration in days</Text>
          <TextInput
            accessibilityLabel="Challenge duration in days"
            keyboardType="number-pad"
            onChangeText={setDuration}
            style={styles.input}
            value={duration}
          />

          <Text style={styles.label}>Saving rhythm</Text>
          <View style={styles.schedules}>
            {schedules.map((option) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: schedule === option }}
                key={option}
                onPress={() => setSchedule(option)}
                style={[styles.schedule, schedule === option && styles.selectedSchedule]}
              >
                <Text style={[styles.scheduleText, schedule === option && styles.selectedScheduleText]}>
                  {option === 'FLEXIBLE' ? 'Flexible' : `${option[0]}${option.slice(1).toLowerCase()}`}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.pauseRow}>
            <View style={styles.pauseCopy}>
              <Text style={styles.label}>Allow pausing</Text>
              <Text style={styles.helper}>You can pause this challenge if plans change.</Text>
            </View>
            <Switch
              accessibilityLabel="Allow pausing"
              onValueChange={setAllowPause}
              thumbColor={allowPause ? palette.rose : '#FFFFFF'}
              trackColor={{ false: '#E7D5DE', true: palette.blush }}
              value={allowPause}
            />
          </View>

          <PrimaryButton
            label={saving ? 'Creating…' : 'Create challenge'}
            onPress={() => void createGoal()}
          />
        </View>
      )}
    </Screen>
  );
};

export default CreateGoalScreen;

const styles = StyleSheet.create({
  card: { gap: 12 },
  successTitle: { color: palette.roseDark, fontSize: 13, fontWeight: '800' },
  goalTitle: { color: palette.plum, fontSize: 19, fontWeight: '800' },
  helper: { color: palette.mauve, fontSize: 12, lineHeight: 17 },
  label: { color: palette.plum, fontSize: 12, fontWeight: '700' },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.border,
    color: palette.plum,
    fontSize: 14,
    paddingHorizontal: 13,
  },
  descriptionInput: { minHeight: 86, paddingTop: 12, textAlignVertical: 'top' },
  schedules: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  schedule: { borderRadius: 16, backgroundColor: palette.softPink, paddingHorizontal: 12, paddingVertical: 9 },
  selectedSchedule: { backgroundColor: palette.blush },
  scheduleText: { color: palette.mauve, fontSize: 11, fontWeight: '700' },
  selectedScheduleText: { color: palette.roseDark },
  pauseRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pauseCopy: { flex: 1, gap: 4 },
});
