import { useLocalSearchParams } from 'expo-router';
import { Profile } from '../Profile';

export default function ProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <Profile key={username} username={username} />;
}
