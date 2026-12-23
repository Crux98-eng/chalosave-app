import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { apiConfigurationError } from '@/api';
import { PrimaryButton, Screen } from '@/components/AppUI';
import { palette } from '@/constants/Colors';
import { useSession } from '@/providers/SessionProvider';

const LoginScreen = () => {

  const { signIn, signUp } = useSession();
  const [isRegistering, setIsRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  
  const submit = async () => {

    if (!email.trim() || !password) { Alert.alert('Missing details', 'Enter your email and password.'); return; }
    if (isRegistering && (!fullName.trim() || !phone.trim())) { Alert.alert('Missing details', 'Enter your full name and phone number.'); return; }

    setBusy(true);

    try {

      if (isRegistering) await signUp({ fullName: fullName.trim(), email: email.trim(), phone: phone.trim(), password, termsAccepted: true });
      else await signIn({ identifier: email.trim(), password });
      router.back();

    }
    catch (error) { Alert.alert('Could not continue', error instanceof Error ? error.message : apiConfigurationError); }
    finally { setBusy(false); }
  };

  return <Screen>
    <View style={styles.hero}>
      <Text style={styles.eyebrow}>CHALOSAVE</Text>
      <Text style={styles.title}>{isRegistering ? 'Start saving with intention.' : 'Welcome back.'}</Text>
      <Text style={styles.copy}>Your savings records stay private and are never treated as verified deposits.</Text>
    </View>
    <View style={styles.form}>
      {isRegistering ? <Field label="Full name" value={fullName} onChangeText={setFullName} autoCapitalize="words" /> : null}

      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      {isRegistering ? <Field label="Phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" /> : null}
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
      <PrimaryButton label={busy ? 'Please wait…' : isRegistering ? 'Create account' : 'Sign in'} onPress={submit} />
      {busy ? <ActivityIndicator color={palette.rose} /> : null}
      <Pressable disabled={busy} onPress={() => setIsRegistering((value) => !value)}>
        <Text style={styles.switch}>{isRegistering ? 'Already have an account? Sign in' : 'New here? Create an account'}</Text>
      </Pressable>
      <Text style={styles.terms}>By continuing, you agree that ChaloSave only records savings you report yourself.</Text>
    </View>
  </Screen>;
};

const Field = ({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) => <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput {...props} style={styles.input} placeholderTextColor={palette.mauve} /></View>;

export default LoginScreen;
const styles = StyleSheet.create({
  hero: {
    backgroundColor: palette.rose,
    marginHorizontal: -20,
    marginTop: -20,
    padding: 24, paddingTop: 42,
    paddingBottom: 34,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34
  },
  eyebrow: {
    color: '#FFE5F1',
    fontWeight: '800',
    letterSpacing: 1.2,
    fontSize: 11
  },
  title: {
    color: palette.white,
    fontSize: 29,
    fontWeight: '800',
    marginTop: 7
  },
  copy: {
    color: '#FFE5F1',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
    maxWidth: 300
  },
  form: {
    gap: 16,
    paddingTop: 8
  },
  field: { gap: 7 },

  label: {
    color: palette.plum,
    fontSize: 12,
    fontWeight: '800'
  },
  input: {
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    color: palette.plum,
    fontSize: 14
  }, switch: {
    color: palette.rose,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    padding: 4
  },
  terms: {
    color: palette.mauve,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 14
  },
});
