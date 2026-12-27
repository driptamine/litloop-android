import { useScreenTopInset } from '../../../ScreenTopInset';
import { AccountMenu } from '../../../AccountMenu';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSearchSuggestions, getWebSearchPage, type WebSearchResult } from '../../../api';
import { themedStyles, useAppTheme } from '../../../AppTheme';
import { usePagedList } from '../../../usePagedList';

function queryIsTooLong(query: string) {
  // The API limits the UTF-8 length, counting each URL-encoded byte once.
  const encoded = new URLSearchParams({ q: query }).toString().slice(2);
  return encoded.replace(/%[\da-f]{2}/gi, 'x').length > 500;
}

export default function WebSearchScreen() {
  const { query } = useLocalSearchParams<{ query?: string | string[] }>();
  const term = (Array.isArray(query) ? query[0] : query)?.trim() ?? '';
  return <WebSearch key={term} query={term} />;
}

function WebSearch({ query }: { query: string }) {
  const { colors, mode } = useAppTheme();
  const styles = useStyles();
  const topInset = useScreenTopInset();
  const [input, setInput] = useState(query);
  const [suggestions, setSuggestions] = useState<{ term: string; items: string[] }>();
  const [showQueryError, setShowQueryError] = useState(() => queryIsTooLong(query));
  const term = input.trim();
  const matchingSuggestions = suggestions?.term === term && term !== query ? suggestions.items : [];

  const getPage = useCallback(async (page: number, signal: AbortSignal) => {
    if (!query || queryIsTooLong(query)) return { items: [], next: null };
    return getWebSearchPage(query, page, signal);
  }, [query]);
  const { items, loading, failedPage, hasMore, loadMore, retry } = usePagedList(getPage);

  useEffect(() => {
    if (term.length < 2 || term === query || queryIsTooLong(term)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      getSearchSuggestions(term, controller.signal)
        .then(matches => {
          if (!controller.signal.aborted) setSuggestions({ term, items: matches });
        })
        .catch(() => {});
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, term]);

  function submit(value: string) {
    const normalized = value.trim();
    if (!normalized) return;
    if (queryIsTooLong(normalized)) {
      setShowQueryError(true);
      return;
    }
    Keyboard.dismiss();
    if (normalized === query) {
      setInput(query);
      if (failedPage === 1) retry();
    } else {
      router.setParams({ query: normalized });
    }
  }

  function clear() {
    setInput('');
    setShowQueryError(false);
    if (query) router.setParams({ query: undefined });
  }

  const showResults = query && !queryIsTooLong(query);
  const browserSearch = `https://search.brave.com/search?${new URLSearchParams({ q: query })}`;

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={[styles.header, { marginTop: topInset + 6 }]}>
        <AccountMenu />
        <Text accessibilityRole="header" style={[styles.title,{flex:1}]}>Web Search</Text>
      </View>
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={20} color={colors.secondary} />
        <TextInput
          accessibilityLabel="Search the web"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardAppearance={mode}
          onChangeText={value => {
            setInput(value);
            setShowQueryError(false);
          }}
          onSubmitEditing={() => submit(input)}
          placeholder="Search the web"
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          selectionColor={colors.accent}
          style={styles.input}
          value={input}
        />
        {input ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={clear} style={styles.iconButton}>
            <Ionicons name="close-circle-outline" size={21} color={colors.secondary} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search"
          disabled={!term}
          onPress={() => submit(input)}
          style={({ pressed }) => [styles.submit, !term && styles.disabled, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-forward" size={22} color={colors.onAction} />
        </Pressable>
      </View>
      {showQueryError ? <Text accessibilityRole="alert" style={styles.inputError}>Search query is too long.</Text> : null}
      {matchingSuggestions.length > 0 ? (
        <FlatList
          data={matchingSuggestions}
          keyExtractor={item => item}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={item} onPress={() => submit(item)}
              style={({ pressed }) => [styles.suggestion, pressed && styles.rowPressed]}>
              <Ionicons name="search-outline" size={18} color={colors.accent} />
              <Text style={styles.suggestionText} numberOfLines={2}>{item}</Text>
              <Ionicons name="arrow-up-outline" size={17} color={colors.secondary} style={styles.suggestionArrow} />
            </Pressable>
          )}
        />
      ) : showResults ? (
        <FlatList
          data={items}
          keyExtractor={item => item.id}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => <ResultCard result={item} />}
          ListFooterComponent={loading ? (
            <ActivityIndicator accessibilityLabel="Searching the web" style={styles.feedback} color={colors.accent} />
          ) : failedPage !== null || items.length === 0 ? (
            <View style={styles.feedback}>
              <Text accessibilityRole={failedPage === null ? undefined : 'alert'} style={styles.feedbackText}>
                {failedPage === null ? 'No results found.' : failedPage === 1 ? 'Web search is currently unavailable.' : 'Could not load more results.'}
              </Text>
              <View style={styles.actions}>
                {failedPage !== null ? (
                  <Pressable accessibilityRole="button" onPress={retry} style={styles.action}>
                    <Text style={styles.actionText}>Try again</Text>
                  </Pressable>
                ) : null}
                <Link href={browserSearch} asChild target="_blank" rel="noreferrer">
                  <Pressable accessibilityRole="link" accessibilityLabel="Search on Brave" style={styles.action}>
                    <Text style={styles.actionText}>Search on Brave</Text>
                    <Ionicons name="open-outline" size={16} color={colors.accent} />
                  </Pressable>
                </Link>
              </View>
            </View>
          ) : hasMore ? (
            <View style={styles.feedback}>
              <Pressable accessibilityRole="button" accessibilityLabel="Load more results" onPress={loadMore} style={styles.action}>
                <Text style={styles.actionText}>Load more</Text>
              </Pressable>
            </View>
          ) : undefined}
        />
      ) : null}
    </SafeAreaView>
  );
}

function ResultCard({ result }: { result: WebSearchResult }) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const [failedFavicon, setFailedFavicon] = useState<string>();

  return (
    <Link href={result.url} asChild target="_blank" rel="noreferrer">
      <Pressable accessibilityRole="link" accessibilityLabel={`${result.title}, ${result.hostname}`}
        style={({ pressed }) => [styles.result, pressed && styles.rowPressed]}>
        <View style={styles.site}>
          <View style={styles.favicon}>
            {result.favicon && result.favicon !== failedFavicon ? (
              <Image source={{ uri: result.favicon }} style={styles.faviconImage} onError={() => setFailedFavicon(result.favicon)} />
            ) : <Ionicons name="globe-outline" size={15} color={colors.accent} />}
          </View>
          <Text style={styles.hostname} numberOfLines={1}>{result.hostname}</Text>
          <Ionicons name="open-outline" size={15} color={colors.secondary} />
        </View>
        <Text style={styles.resultTitle} numberOfLines={2}>{result.title}</Text>
        {result.description ? <Text style={styles.description} numberOfLines={3}>{result.description}</Text> : null}
      </Pressable>
    </Link>
  );
}

const useStyles = themedStyles(colors => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginHorizontal: 16, marginTop: 6, marginBottom: 6 },
  title: { flexShrink: 1, color: colors.text, fontSize: 24, fontWeight: '700' },
  searchBar: {
    minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 14, marginBottom: 10,
    paddingLeft: 15, paddingRight: 5, borderRadius: 28, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 8, color: colors.text, fontSize: 16 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  submit: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.action, alignItems: 'center', justifyContent: 'center' },
  disabled: { backgroundColor: colors.disabled },
  pressed: { opacity: 0.8 },
  content: { paddingHorizontal: 14, paddingBottom: 16, gap: 8, width: '100%', maxWidth: 640, alignSelf: 'center' },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.surface },
  suggestionText: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15 },
  suggestionArrow: { transform: [{ rotate: '-45deg' }] },
  rowPressed: { backgroundColor: colors.surfacePressed },
  inputError: { color: colors.error, paddingHorizontal: 16, paddingBottom: 8 },
  feedback: { alignItems: 'center', paddingVertical: 20, gap: 8 },
  feedbackText: { color: colors.secondary, textAlign: 'center', fontSize: 14 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: colors.accentSoft },
  actionText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  result: { padding: 13, gap: 6, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  site: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  favicon: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.accentSoft },
  faviconImage: { width: 16, height: 16 },
  hostname: { flex: 1, color: colors.secondary, fontSize: 13 },
  resultTitle: { color: colors.accent, fontSize: 17, fontWeight: '700' },
  description: { color: colors.body, fontSize: 14, lineHeight: 20 },
}));
