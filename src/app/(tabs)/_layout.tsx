import { Tabs } from 'expo-router';

export default function MainTabs() {
  // SDK 58 renders only declared tabs, even when the bar is supplied by the root layout.
  return (
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: 'transparent' } }}>
      <Tabs.Screen name="feed" />
      <Tabs.Screen name="fyp" />
      <Tabs.Screen name="search/web" />
      <Tabs.Screen name="chat" />
      <Tabs.Screen name="music" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
