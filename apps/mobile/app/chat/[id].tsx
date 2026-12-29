import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, USE_MOCKS } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth';
import { useSettings } from '../../src/lib/settings';
import { createChatSocket } from '../../src/lib/socket';
import { colors, radius } from '../../src/theme';
import { formatINR, type ChatMessage, type ChatThread } from '../../src/types';

// One DM conversation. Real mode: REST load/send + socket 'dm_message'
// push, with a slow poll as fallback. Mock mode: in-memory store with a
// demo auto-reply, polled so the reply appears.
export default function ChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const settingsUserId = useSettings((s) => s.currentUserId);
  const myId = USE_MOCKS ? 'me' : (authUser?.id ?? settingsUserId);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const scrollEnd = () =>
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const [threads, msgs] = await Promise.all([
          api.getChatThreads().catch(() => [] as ChatThread[]),
          api.getChatMessages(id),
        ]);
        setThread(threads.find((t) => t.id === id) ?? null);
        setMessages((prev) =>
          msgs.length === prev.length &&
          msgs[msgs.length - 1]?.id === prev[prev.length - 1]?.id
            ? prev
            : msgs,
        );
        setError(null);
      } catch (e) {
        if (!quiet)
          setError(e instanceof Error ? e.message : 'Could not load chat.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    void load().then(scrollEnd);
    // Poll fallback (also surfaces the mock auto-reply).
    const poll = setInterval(() => void load(true), USE_MOCKS ? 2000 : 8000);
    return () => clearInterval(poll);
  }, [load]);

  // Real-time push in real mode.
  useEffect(() => {
    if (USE_MOCKS) return;
    const socket = createChatSocket();
    socket.on('dm_message', ({ threadId, message }) => {
      if (threadId !== id) return;
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message],
      );
      scrollEnd();
    });
    return () => {
      socket.disconnect();
    };
  }, [id]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setDraft('');
    setSending(true);
    try {
      const message = await api.sendChatMessage(id, body);
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message],
      );
      scrollEnd();
    } catch (e) {
      setDraft(body);
      setError(e instanceof Error ? e.message : 'Message failed to send.');
    } finally {
      setSending(false);
    }
  };

  const otherName =
    thread?.otherUser.shopName ?? thread?.otherUser.name ?? 'Seller';

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{otherName[0]?.toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{otherName}</Text>
          <Text style={styles.sub}>
            {thread?.otherUser.accountType === 'BUYER' ? 'Buyer' : 'Seller'} on ShopOn
          </Text>
        </View>
      </View>
      {thread?.product ? (
        <Pressable
          style={styles.productBar}
          onPress={() =>
            router.push({
              pathname: '/product/[id]',
              params: { id: thread.product!.id },
            })
          }
        >
          <Text style={styles.productText} numberOfLines={1}>
            {thread.product.emoji ?? '🛍️'} {thread.product.title} ·{' '}
            {formatINR(thread.product.pricePaise)} ›
          </Text>
        </Pressable>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
          onContentSizeChange={scrollEnd}
          ListEmptyComponent={
            <Text style={styles.empty}>
              Say hello to {otherName} 👋 Ask about stock, delivery or offers.
            </Text>
          }
          renderItem={({ item }) => {
            const mine = item.senderId === myId;
            return (
              <View style={[styles.row, mine && styles.rowMine]}>
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  <Text style={mine ? styles.textMine : styles.text}>{item.body}</Text>
                  <Text style={[styles.time, mine && styles.timeMine]}>
                    {new Date(item.createdAt).toLocaleTimeString('en-IN', {
                      hour: 'numeric', minute: '2-digit',
                    })}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder={`Message ${otherName}…`}
          placeholderTextColor={colors.textFaint}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={() => void send()}
          returnKeyType="send"
          multiline
        />
        <Pressable
          style={[styles.sendBtn, sending && styles.btnDisabled]}
          onPress={() => void send()}
          disabled={sending}
        >
          <Ionicons name="send" size={18} color="#fff" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  avatar: {
    width: 44, height: 44, borderRadius: radius.pill,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  name: { color: colors.text, fontWeight: '800', fontSize: 16 },
  sub: { color: colors.textMuted, fontSize: 12 },
  productBar: {
    backgroundColor: colors.primarySoft, marginHorizontal: 16, marginTop: 10,
    borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 9,
  },
  productText: { color: colors.primaryDark, fontWeight: '700', fontSize: 13 },
  error: { color: colors.primaryDark, fontWeight: '600', padding: 16, paddingBottom: 0 },
  empty: { color: colors.textMuted, textAlign: 'center', padding: 24 },
  row: { flexDirection: 'row', marginBottom: 10 },
  rowMine: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '78%', borderRadius: radius.lg, padding: 12 },
  bubbleMine: { backgroundColor: colors.primary },
  bubbleTheirs: { backgroundColor: colors.surfaceMuted },
  text: { color: colors.text, lineHeight: 20 },
  textMine: { color: '#fff', lineHeight: 20 },
  time: { color: colors.textFaint, fontSize: 11, marginTop: 4, textAlign: 'right' },
  timeMine: { color: '#ffd3e2' },
  inputRow: {
    flexDirection: 'row', gap: 8, padding: 12, alignItems: 'flex-end',
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  input: {
    flex: 1, backgroundColor: colors.surfaceMuted, borderRadius: radius.lg,
    paddingHorizontal: 16, paddingVertical: 11, color: colors.text, maxHeight: 110,
  },
  sendBtn: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.5 },
});
