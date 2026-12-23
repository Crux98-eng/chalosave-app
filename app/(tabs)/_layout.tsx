import { Tabs } from 'expo-router';
import { Platform, Text, View } from 'react-native';

import { palette } from '@/constants/Colors';

const icons: Record<string, string> = { index: '⌂', explore: '⌕', savings: '◒', community: '♡', profile: '◉' };

const TabLayout = () => {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false, tabBarActiveTintColor: palette.rose, tabBarInactiveTintColor: '#B7A1AC',
        tabBarStyle: { height: Platform.select({ ios: 84, default: 68 }), paddingTop: 8, paddingBottom: Platform.select({ ios: 20, default: 8 }), borderTopColor: palette.border, backgroundColor: palette.surface, elevation: 0 },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700' },
        tabBarIcon: ({ color, focused }) => <View style={{ alignItems: 'center', justifyContent: 'center', width: 28, height: 25 }}>{focused ? <View style={{ position: 'absolute', top: -3, width: 21, height: 21, borderRadius: 11, backgroundColor: palette.blush }} /> : null}<Text style={{ color, fontSize: route.name === 'explore' ? 26 : 23, fontWeight: '700', lineHeight: 25 }}>{icons[route.name]}</Text></View>,
      })}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
      <Tabs.Screen name="savings" options={{ title: 'My Savings' }} />
      <Tabs.Screen name="community" options={{ title: 'Community' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
};

export default TabLayout;
