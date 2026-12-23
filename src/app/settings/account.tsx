import { launchImageLibraryAsync } from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { AccountOptions } from '../../AccountOptions';
import {
  changePassword,
  editAccount,
  getAccount,
  HttpError,
  resolveMediaUrl,
  setAvatar,
  type Upload,
} from '../../api';
import { useAppTheme } from '../../AppTheme';
import { ChatAvatar } from '../../ChatAvatar';
import { PageHeader } from '../../PageHeader';
import { useSession } from '../../Session';
import type { ChatUser } from '../../types';

export default function Settings() {
  const { session } = useSession();
  return session ? <Editor key={session.account.id} account={session.account} /> : null;
}

function Editor({ account }: { account: ChatUser }) {
  const { colors } = useAppTheme();
  const { updateAccount } = useSession();
  const [me, setMe] = useState(account);
  const [name, setName] = useState<string>();
  const [username, setUsername] = useState<string>();
  const [photo, setPhoto] = useState<Upload>();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ password: false, error: false, text: '' });
  const [loaded, setLoaded] = useState(false);
  const displayName = name ?? me.full_name ?? '';
  const handle = username ?? me.username ?? '';
  useEffect(() => {
    const controller = new AbortController();
    getAccount(controller.signal)
      .then((user) => {
        if (!controller.signal.aborted && user.id === account.id)
          setMe({ ...user, full_name: user.full_name ?? account.full_name });
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });
    return () => controller.abort();
  }, [account]);

  async function choose() {
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (result.canceled) return;
      const image = result.assets[0];
      setPhoto({
        uri: image.uri,
        name: image.fileName || 'avatar.jpg',
        type: image.mimeType || 'image/jpeg',
        file: image.file,
        kind: 'photo',
      });
      setNotice({ password: false, error: false, text: '' });
    } catch {
      setNotice({ password: false, error: true, text: 'Could not open photos.' });
    }
  }

  async function save(security: boolean) {
    if (busy) return;
    setBusy(true);
    setNotice({ password: security, error: false, text: '' });
    let failure = 'Could not save profile.';
    try {
      if (security) {
        failure =
          'Could not change password. Check your current password and use 8–72 bytes for the new one.';
        await changePassword(current, password);
        setCurrent('');
        setPassword('');
        setNotice({ password: true, error: false, text: 'Password changed.' });
        return;
      }
      const result = await editAccount(handle.trim(), displayName.trim());
      const local = result.full_name === undefined && !!displayName.trim();
      const updated = {
        id: account.id,
        username: result.username,
        full_name: result.full_name ?? displayName.trim(),
        avatar: result.avatar ?? me.avatar,
      };
      await updateAccount(updated);
      setMe(updated);
      setUsername(undefined);
      setName(undefined);
      if (photo) {
        failure = 'Profile saved. Could not upload the avatar. Try again.';
        const { avatar } = await setAvatar(photo);
        await updateAccount({ ...updated, avatar });
        setMe({ ...updated, avatar });
        setPhoto(undefined);
      }
      setNotice({
        password: false,
        error: false,
        text: local
          ? 'Profile saved. Display name is saved only on this device until the server supports it.'
          : 'Profile saved.',
      });
    } catch (error) {
      setNotice({
        password: security,
        error: true,
        text: error instanceof HttpError && error.status === 409 ? 'Username is already in use.' : failure,
      });
    } finally {
      setBusy(false);
    }
  }

  function field(label: string, value: string, change: (value: string) => void, secure = false) {
    return (
      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.secondary }}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={change}
          editable={!busy}
          secureTextEntry={secure}
          autoCorrect={false}
          autoCapitalize="none"
          maxLength={label === 'Name' ? 100 : 255}
          style={{
            backgroundColor: colors.surfaceMuted,
            color: colors.text,
            borderRadius: 12,
            padding: 14,
            fontSize: 16,
          }}
        />
      </View>
    );
  }
  function submit(security: boolean, invalid: boolean) {
    const disabled = invalid || busy;
    return (
      <>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => save(security)}
          style={{
            padding: 14,
            alignItems: 'center',
            borderRadius: 24,
            backgroundColor: disabled ? colors.disabled : colors.action,
          }}
        >
          <Text style={{ color: colors.onAction, fontWeight: '700' }}>
            {security ? 'Change password' : 'Save profile'}
          </Text>
        </Pressable>
        {notice.password === security && !!notice.text && (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: notice.error ? colors.error : colors.positive }}
          >
            {notice.text}
          </Text>
        )}
      </>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Account" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, gap: 14 }}>
        <Pressable
          disabled={busy}
          onPress={choose}
          style={{ alignSelf: 'center', alignItems: 'center', gap: 8 }}
        >
          <ChatAvatar size={88} round label={handle} uri={photo?.uri ?? resolveMediaUrl(me.avatar)} />
          <Text style={{ color: colors.accent }}>Change avatar</Text>
        </Pressable>
        {field('Name', displayName, setName)}
        {field('Username', handle, setUsername)}
        {submit(false, !loaded || !handle.trim())}
        <Text style={{ color: colors.text, fontSize: 19, fontWeight: '700', marginTop: 12 }}>Password</Text>
        {field('Current password', current, setCurrent, true)}
        {field('New password', password, setPassword, true)}
        {submit(true, !current || !password)}
        <View
          pointerEvents={busy ? 'none' : 'auto'}
          style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 16, marginTop: 12 }}
        >
          <AccountOptions />
        </View>
      </ScrollView>
    </View>
  );
}
