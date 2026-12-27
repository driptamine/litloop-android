import { useScreenTopInset } from './ScreenTopInset';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Documents from 'expo-document-picker';
import { type ComponentRef, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MyTracks } from './Attachments';
import { useAppTheme } from './AppTheme';
import { UploadProgressView } from './UploadProgress';
import { uploadLibraryTrack, type Upload, type UploadProgress } from './api';
import { FeedHeader, feedHeaderHeight } from './FeedHeader';
import type { MediaItem } from './media';
import { router } from 'expo-router';
import { PageHeader } from './PageHeader';
import { PhoneMusic } from './PhoneMusic';
import { useSession } from './Session';

export default function MyMusicScreen({ tab = false }: { tab?: boolean }) {
  const { session } = useSession();
  const { colors } = useAppTheme();
  const topInset = useScreenTopInset();
  const [picker, setPicker] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [transfer, setTransfer] = useState<UploadProgress>();
  const [revision, setRevision] = useState(0);
  const pending = useRef(false);
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);
  const listRef = useRef<FlatList<MediaItem>>(null);
  function searchMusic() {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    requestAnimationFrame(() => searchRef.current?.focus());
  }
  const username = session?.account.username;

  async function upload(file: Upload) {
    if (pending.current) return;
    pending.current = true;
    setUploading(true);
    setError('');
    try {
      await uploadLibraryTrack(file, setTransfer);
      setRevision((value) => value + 1);
      setPicker(false);
    } catch {
      setError('Could not upload this track. Try again.');
    } finally {
      pending.current = false;
      setUploading(false);
      setTransfer(undefined);
    }
  }

  async function choose() {
    setError('');
    if (Platform.OS === 'android') {
      setPicker(true);
      return;
    }
    try {
      const result = await Documents.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
      if (result.canceled) return;
      const file = result.assets[0];
      await upload({
        kind: 'track',
        uri: file.uri,
        name: file.name,
        type: file.mimeType || 'audio/mpeg',
        file: file.file,
        size: file.size,
      });
    } catch {
      setError('Could not open the audio picker.');
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {tab ? (
        <FeedHeader title="My Music" onSearch={searchMusic} searchLabel="Search My Music" />
      ) : (
        <PageHeader title="My Music" />
      )}
      {!session && (
        <Pressable onPress={() => router.navigate('/profile')} style={{ padding: 16, marginTop: tab ? feedHeaderHeight + topInset : 0 }}>
          <Text style={{ color: colors.accent }}>Sign in to view your music.</Text>
        </Pressable>
      )}
      {!!session && (
        username && <MyTracks
          key={username + revision}
          username={username}
          topPadding={tab ? feedHeaderHeight + topInset : 0}
          searchRef={searchRef}
          listRef={listRef}
          header={<>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Upload music from phone"
            disabled={uploading}
            onPress={() => void choose()}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16 }}
          >
            {uploading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Ionicons name="cloud-upload-outline" size={24} color={colors.accent} />
            )}
            <Text style={{ color: colors.accent, fontWeight: '700' }}>
              {uploading ? 'Uploading…' : 'Upload from phone'}
            </Text>
          </Pressable>
          {uploading && transfer && !picker && <UploadProgressView progress={transfer} />}
          {!!error && !picker && (
            <Text accessibilityRole="alert" style={{ color: colors.error, padding: 12 }}>
              {error}
            </Text>
          )}
          </>}
        />
      )}
      <Modal
        visible={picker}
        statusBarTranslucent
        navigationBarTranslucent
        animationType="slide"
        onRequestClose={() => {
          if (!pending.current) setPicker(false);
        }}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close track picker"
              disabled={uploading}
              onPress={() => setPicker(false)}
              style={{ padding: 10 }}
            >
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
            <Text style={{ flex: 1, color: colors.text, fontWeight: '700', fontSize: 18 }}>Upload music</Text>
            {uploading && <ActivityIndicator color={colors.accent} />}
          </View>
          {!!error && (
            <Text accessibilityRole="alert" style={{ color: colors.error, padding: 12 }}>
              {error}
            </Text>
          )}
          {uploading && transfer && <UploadProgressView progress={transfer} />}
          {picker && (
            <PhoneMusic
              files={[]}
              setFiles={() => {}}
              disabled={uploading}
              onUpload={(file) => void upload(file)}
            />
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
