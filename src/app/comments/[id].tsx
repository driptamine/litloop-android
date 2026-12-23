import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { CommentThread } from '../../CommentThread';
import { PageHeader } from '../../PageHeader';

export default function Thread() {
  const id = Number(useLocalSearchParams().id);
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Comments" />
      {Number.isSafeInteger(id) && id > 0 && <CommentThread key={id} id={id} />}
    </View>
  );
}
