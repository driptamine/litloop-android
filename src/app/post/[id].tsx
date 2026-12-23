import { useLocalSearchParams } from 'expo-router';
import { PostDetail } from '../../PostDetail';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PostDetail key={id} id={Number(id)} />;
}
