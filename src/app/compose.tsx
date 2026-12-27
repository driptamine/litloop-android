import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { UploadProgressView } from '../UploadProgress';
import { createPost, HttpError, type Upload, type UploadProgress } from '../api';
import { Attachments, PendingFiles } from '../Attachments';
import { PageHeader } from '../PageHeader';
import { useAppTheme } from '../AppTheme';

export default function Compose() {
  const { colors } = useAppTheme();
  const [text, edit] = useState('');
  const [files, setFiles] = useState<Upload[]>([]);
  const [open, show] = useState(false);
  const [pending, sending] = useState(false);
  const [error, fail] = useState('');
  const [stage, progress] = useState('');
  const [transfer, setTransfer] = useState<UploadProgress>();
  const inFlight = useRef(false);
  const disabled = pending || (!text.trim() && !files.length);
  async function publish() {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    sending(true);
    fail('');
    let step = 'Publishing…';
    try {
      await createPost(text.trim(), files, (value) => {
        step = value;
        progress(value);
      }, setTransfer);
      router.dismissTo({ pathname: '/feed', params: { published: String(Date.now()) } });
    } catch (e) {
      const reason =
        e instanceof HttpError ? (e.status === 413 ? 'File too large' : 'HTTP ' + e.status) : 'Please retry';
      fail(step.replace('…', '') + ' failed. ' + reason + '.');
      inFlight.current = false;
      sending(false);
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="New post" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14 }}>
        <TextInput
          multiline
          autoFocus
          editable={!pending}
          value={text}
          onChangeText={edit}
          maxLength={100}
          placeholder="What's happening?"
          placeholderTextColor={colors.secondary}
          style={{
            minHeight: 130,
            textAlignVertical: 'top',
            backgroundColor: colors.surface,
            color: colors.text,
            padding: 16,
            borderRadius: 16,
            fontSize: 18,
          }}
        />
        <Text style={{ color: colors.secondary, alignSelf: 'flex-end' }}>{text.length}/100</Text>
        {pending && transfer && <UploadProgressView progress={transfer} />}
        <PendingFiles files={files} setFiles={setFiles} disabled={pending} />
        <Pressable
          disabled={pending}
          onPress={() => {
            Keyboard.dismiss();
            show(true);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}
        >
          <Ionicons name="attach" size={25} color={colors.accent} />
          <Text style={{ color: colors.accent }}>Photos, videos or music</Text>
        </Pressable>
        {!!error && <Text style={{ color: colors.error }}>{error}</Text>}
        <Pressable
          disabled={disabled}
          onPress={publish}
          style={{
            backgroundColor: disabled ? colors.disabled : colors.action,
            borderRadius: 24,
            padding: 14,
            alignItems: 'center',
          }}
        >
          <Text style={{ color: colors.onAction, fontWeight: '700' }}>{pending ? stage : 'Publish'}</Text>
        </Pressable>
      </ScrollView>
      {open && <Attachments post files={files} setFiles={setFiles} close={() => show(false)} />}
    </View>
  );
}
