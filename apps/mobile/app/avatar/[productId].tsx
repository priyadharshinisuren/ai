import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import AnimatedAvatar from '../../src/components/AnimatedAvatar';
import AvatarPicker from '../../src/components/AvatarPicker';
import { ProductThumb } from '../../src/components/ProductRow';
import { api } from '../../src/lib/api';
import {
  AVATARS,
  getAvatar,
  getSavedAvatarChoice,
  isAvatarId,
  saveAvatarChoice,
} from '../../src/lib/avatars';
import { SUGGESTED_QUESTIONS } from '../../src/lib/avatarQa';
import {
  EXPRESSION_META,
  expressionForAnswer,
  type AvatarExpression,
} from '../../src/lib/avatarLive';
import { useAvatarSpeech } from '../../src/lib/useAvatarSpeech';
import { useCart } from '../../src/store/cart';
import { colors, radius } from '../../src/theme';
import { formatINR, type AvatarInfo } from '../../src/types';

// AI Avatar Presenter with presenter selection (Aria/Kabir/Meera/Pip).
// Picker at the top switches the animated look/colors, regenerates the
// script in that persona's tone (API ?avatarId= preview override, or
// mock avatarQa), re-pitches TTS to the persona voice, and sends Q&A
// with avatarId. Initial presenter: ?avatarId= route param (seller
// preview) > customer's saved choice for this product > product's own
// avatarId > Aria. Switching saves the choice per product
// (AsyncStorage). Script playback: sentence-highlighted typewriter +
// Play/Pause via expo-speech, sentence-by-sentence so pause/resume
// works on every platform. Q&A answers stay grounded in the product
// record (API in real mode, avatarQa.ts rules in mock mode).

interface QaLine {
  id: string;
  role: 'user' | 'avatar';
  text: string;
  /** Presenter who answered (avatar lines only), so history keeps its
   *  name/face after switching presenters. */
  avatarId?: string;
  avatarName?: string;
}

const splitSentences = (script: string): string[] =>
  script.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [script];

export default function AvatarPresenter() {
  const { productId, avatarId: previewAvatarId } = useLocalSearchParams<{
    productId: string;
    avatarId?: string;
  }>();
  const router = useRouter();
  const add = useCart((s) => s.add);
  const [info, setInfo] = useState<AvatarInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [sentenceIdx, setSentenceIdx] = useState(-1);
  const [expression, setExpression] = useState<AvatarExpression>('happy');
  const [qa, setQa] = useState<QaLine[]>([]);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const listRef = useRef<FlatList<QaLine>>(null);
  const greetedRef = useRef(false);
  const speechRef = useRef<ReturnType<typeof useAvatarSpeech> | null>(null);

  const persona = info?.avatar ?? getAvatar(previewAvatarId);
  const available = info?.availableAvatars?.length
    ? info.availableAvatars
    : AVATARS;
  // Clear sentence-by-sentence speech with lip-sync + captions.
  const speech = useAvatarSpeech(persona);
  const speaking = speech.speaking;
  const stopSpeech = speech.stop;
  speechRef.current = speech;

  const load = useCallback(() => {
    setError(null);
    void (async () => {
      // Seller preview param wins; then the customer's saved choice;
      // otherwise let the API/mock resolve the product's presenter.
      const initial =
        (isAvatarId(previewAvatarId) ? previewAvatarId : null) ??
        (await getSavedAvatarChoice(productId)) ??
        undefined;
      const data = await api.getProductAvatar(productId, initial);
      setInfo(data);
      if (!greetedRef.current) {
        greetedRef.current = true;
        setExpression('happy');
        setTimeout(() => speechRef.current?.speak(data.avatar.greeting, { priority: 2 }), 600);
      }
      const past = await api.getAvatarQuestions(productId).catch(() => []);
      setQa(
        past
          .slice()
          .reverse()
          .flatMap((q) => [
            { id: `${q.id}-u`, role: 'user' as const, text: q.question },
            {
              id: `${q.id}-a`,
              role: 'avatar' as const,
              text: q.answer,
              avatarId: data.avatar.id,
              avatarName: data.avatar.name,
            },
          ]),
      );
    })().catch((e) =>
      setError(e instanceof Error ? e.message : 'Could not load the avatar.'),
    );
  }, [productId, previewAvatarId]);

  useEffect(load, [load]);

  const switchAvatar = async (avatarId: string) => {
    if (!info || switching || avatarId === info.avatar.id) return;
    stopSpeech();
    setSentenceIdx(-1);
    setSwitchError(null);
    setSwitching(true);
    try {
      const data = await api.getProductAvatar(productId, avatarId);
      setInfo(data);
      // Remember this customer's presenter for this product.
      await saveAvatarChoice(productId, data.avatar.id);
      setQa((prev) => [
        ...prev,
        {
          id: `greet-${Date.now()}`,
          role: 'avatar',
          text: data.avatar.greeting,
          avatarId: data.avatar.id,
          avatarName: data.avatar.name,
        },
      ]);
      setExpression('excited');
      setTimeout(() => {
        speechRef.current?.speak(data.avatar.greeting, {
          priority: 3,
          interrupt: true,
          onDone: () => setExpression('happy'),
        });
      }, 350);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (e) {
      setSwitchError(
        e instanceof Error
          ? e.message
          : 'Could not switch presenter. Try again.',
      );
    } finally {
      setSwitching(false);
    }
  };

  const sentences = useMemo(
    () => (info ? splitSentences(info.script) : []),
    [info],
  );

  const speakFrom = useCallback(
    (idx: number) => {
      if (idx >= sentences.length) {
        setSentenceIdx(-1);
        return;
      }
      setExpression('happy');
      speech.speakChunks(sentences.slice(idx), {
        priority: 2,
        interrupt: true,
        onChunk: (i) => setSentenceIdx(idx + i),
        onDone: () => {
          setSentenceIdx(-1);
          setExpression('happy');
        },
      });
    },
    [sentences, speech],
  );

  const toggleSpeech = () => {
    if (speaking) {
      stopSpeech();
    } else {
      speakFrom(sentenceIdx >= 0 ? sentenceIdx : 0);
    }
  };

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question || asking || !info) return;
    const askedPersona = info.avatar;
    setDraft('');
    setAsking(true);
    setExpression('thinking');
    setQa((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: question }]);
    try {
      // Small delay so the typing indicator reads naturally in mock mode.
      const [result] = await Promise.all([
        api.askAvatar(productId, question, askedPersona.id),
        new Promise((r) => setTimeout(r, 650)),
      ]);
      setQa((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'avatar',
          text: result.answer,
          avatarId: result.avatar?.id ?? askedPersona.id,
          avatarName: result.avatar?.name ?? askedPersona.name,
        },
      ]);
      // Answer out loud with a matching facial expression; unknown
      // specs get a polite surprised face, deals get excited.
      setExpression(expressionForAnswer(result.answer));
      speech.speak(result.answer, {
        priority: 3,
        interrupt: true,
        onDone: () => setExpression('happy'),
      });
    } catch (e) {
      setExpression('surprised');
      setQa((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'avatar',
          text: e instanceof Error ? e.message : 'Sorry, I could not answer that.',
          avatarId: askedPersona.id,
          avatarName: askedPersona.name,
        },
      ]);
    } finally {
      setAsking(false);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    }
  };

  if (!info) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        {error ? (
          <>
            <Text style={styles.muted}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={load}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={styles.muted}>Your presenter is getting ready…</Text>
          </>
        )}
      </View>
    );
  }

  const product = info.product;

  const header = (
    <View>
      {/* Presenter picker */}
      <View style={styles.pickerWrap}>
        <View style={styles.pickerHeader}>
          <Text style={styles.pickerTitle}>Choose your presenter</Text>
          {switching ? (
            <ActivityIndicator color={persona.colors.primary} size="small" />
          ) : null}
        </View>
        <AvatarPicker
          avatars={available}
          selectedId={persona.id}
          onSelect={(id) => void switchAvatar(id)}
          disabled={switching}
        />
        {switchError ? <Text style={styles.switchError}>{switchError}</Text> : null}
      </View>

      {/* Stage */}
      <LinearGradient
        colors={[persona.colors.primary, '#14101c']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.6, y: 1 }}
        style={styles.stage}
      >
        <AnimatedAvatar
          persona={persona}
          size={196}
          speaking={speaking}
          expression={expression}
          mouthLevel={speech.mouthLevel}
          mouthWidth={speech.mouthWidth}
        />
        <Text style={styles.avatarName}>
          {persona.accessory} {persona.name}
        </Text>
        <Text style={[styles.avatarLabel, { color: persona.colors.secondary }]}>
          {persona.label} · {persona.personality}
        </Text>
        <Text style={styles.expressionChip}>
          {EXPRESSION_META[expression].emoji}{' '}
          {speaking ? 'Speaking live' : EXPRESSION_META[expression].label}
          {speech.muted ? ' · muted (captions on)' : ''}
        </Text>
        <View style={styles.voiceControls}>
          <Pressable style={styles.voiceBtn} onPress={speech.toggleMute}>
            <Ionicons
              name={speech.muted ? 'volume-mute' : 'volume-high'}
              size={15}
              color="#fff"
            />
            <Text style={styles.voiceBtnText}>
              {speech.muted ? 'Muted' : 'Voice on'}
            </Text>
          </Pressable>
          <Pressable style={styles.voiceBtn} onPress={() => speakFrom(0)}>
            <Ionicons name="refresh" size={15} color="#fff" />
            <Text style={styles.voiceBtnText}>Replay pitch</Text>
          </Pressable>
          <Pressable style={styles.voiceBtn} onPress={speech.cycleSpeed}>
            <Ionicons name="speedometer" size={15} color="#fff" />
            <Text style={styles.voiceBtnText}>{speech.speed}× speed</Text>
          </Pressable>
        </View>
        <View style={styles.productCard}>
          <ProductThumb product={product} size={52} fontSize={26} />
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {product.title}
            </Text>
            <Text style={[styles.productPrice, { color: persona.colors.secondary }]}>
              {formatINR(product.pricePaise)}
              {product.compareAtPaise
                ? `  ·  MRP ${formatINR(product.compareAtPaise)}`
                : ''}
            </Text>
          </View>
          <Pressable
            style={[styles.addBtn, { backgroundColor: persona.colors.primary }]}
            onPress={() => add(product)}
            accessibilityLabel="Add to cart"
          >
            <Text style={styles.addBtnText}>ADD</Text>
          </Pressable>
        </View>
        {info.highlights.length > 0 ? (
          <View style={styles.highlightRow}>
            {info.highlights.map((h) => (
              <View key={h} style={styles.highlightChip}>
                <Text style={styles.highlightText}>{h}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </LinearGradient>

      {/* Script + speech controls */}
      <View style={styles.scriptCard}>
        <View style={styles.scriptHeader}>
          <Text style={styles.scriptTitle}>{persona.name} presents</Text>
          <Pressable
            style={[styles.playBtn, { backgroundColor: persona.colors.primary }]}
            onPress={toggleSpeech}
          >
            <Ionicons
              name={speaking ? 'pause' : 'play'}
              size={16}
              color="#fff"
            />
            <Text style={styles.playBtnText}>
              {speaking ? 'Pause' : sentenceIdx >= 0 ? 'Resume' : 'Play'}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.script}>
          {sentences.map((sentence, i) => {
            const isCurrent = i === sentenceIdx;
            const shown = isCurrent
              ? sentence
                  .split(' ')
                  .slice(0, Math.max(speech.wordIndex + 2, 1))
                  .join(' ')
              : sentence;
            return (
              <Text
                key={i}
                style={[
                  styles.sentence,
                  isCurrent && {
                    color: persona.colors.primary,
                    fontWeight: '700',
                  },
                  sentenceIdx > i && styles.sentenceDone,
                ]}
              >
                {shown}
                {isCurrent && speaking ? ' ▍' : ' '}
              </Text>
            );
          })}
        </Text>
        <Pressable
          onPress={() =>
            router.push({ pathname: '/product/[id]', params: { id: product.id } })
          }
        >
          <Text style={[styles.viewProduct, { color: persona.colors.primary }]}>
            View product details ›
          </Text>
        </Pressable>
      </View>

      <Text style={styles.qaTitle}>Ask {persona.name} anything</Text>
      <View style={styles.chipsRow}>
        {SUGGESTED_QUESTIONS.map((q) => (
          <Pressable
            key={q}
            style={[styles.chip, { borderColor: persona.colors.primary }]}
            onPress={() => void ask(q)}
          >
            <Text style={[styles.chipText, { color: persona.colors.primary }]}>
              {q}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <FlatList
        ref={listRef}
        data={qa}
        keyExtractor={(m) => m.id}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: 16 }}
        renderItem={({ item }) => (
          <View
            style={[
              styles.bubbleRow,
              item.role === 'user' && styles.bubbleRowUser,
            ]}
          >
            {item.role === 'avatar' ? (
              <AnimatedAvatar
                persona={getAvatar(item.avatarId ?? persona.id)}
                size={30}
                animated={false}
                halo={false}
              />
            ) : null}
            <View
              style={[
                styles.bubble,
                item.role === 'user' ? styles.bubbleUser : styles.bubbleAvatar,
              ]}
            >
              {item.role === 'avatar' && item.avatarName ? (
                <Text
                  style={[
                    styles.bubbleName,
                    { color: getAvatar(item.avatarId).colors.primary },
                  ]}
                >
                  {item.avatarName}
                </Text>
              ) : null}
              <Text
                style={item.role === 'user' ? styles.bubbleTextUser : styles.bubbleText}
              >
                {item.text}
              </Text>
            </View>
          </View>
        )}
        ListFooterComponent={
          asking ? (
            <View style={styles.bubbleRow}>
              <AnimatedAvatar
                persona={persona}
                size={30}
                animated={false}
                halo={false}
                expression="thinking"
              />
              <View style={[styles.bubble, styles.bubbleAvatar]}>
                <Text style={styles.bubbleText}>🤔 {persona.name} is thinking…</Text>
              </View>
            </View>
          ) : null
        }
      />
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder={`Ask ${persona.name} about price, offers, delivery…`}
          placeholderTextColor={colors.textFaint}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={() => void ask(draft)}
          returnKeyType="send"
        />
        <Pressable
          style={[
            styles.sendBtn,
            { backgroundColor: persona.colors.primary },
            asking && styles.btnDisabled,
          ]}
          onPress={() => void ask(draft)}
          disabled={asking}
        >
          <Ionicons name="send" size={18} color="#fff" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stateWrap: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  muted: { color: colors.textMuted, textAlign: 'center' },
  retryBtn: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 24, paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
  pickerWrap: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  pickerHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6,
  },
  pickerTitle: { color: colors.text, fontWeight: '800', fontSize: 16 },
  switchError: { color: colors.primaryDark, fontWeight: '600', marginTop: 6 },
  stage: { alignItems: 'center', padding: 20, paddingBottom: 16 },
  avatarName: { color: '#fff', fontSize: 24, fontWeight: '800', marginTop: 12 },
  avatarLabel: { fontWeight: '700', fontSize: 13, marginTop: 2 },
  expressionChip: { color: '#fff', fontWeight: '700', fontSize: 12, marginTop: 6 },
  voiceControls: {
    flexDirection: 'row', gap: 6, flexWrap: 'wrap',
    justifyContent: 'center', marginTop: 10,
  },
  voiceBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: radius.pill,
    paddingHorizontal: 11, paddingVertical: 6,
  },
  voiceBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  productCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%',
    backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.lg,
    padding: 12, marginTop: 16,
  },
  productTitle: { color: '#fff', fontWeight: '700' },
  productPrice: { fontWeight: '800', marginTop: 3 },
  addBtn: {
    borderRadius: radius.md,
    paddingHorizontal: 14, paddingVertical: 9,
  },
  addBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  highlightRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 6,
    justifyContent: 'center', marginTop: 12,
  },
  highlightChip: {
    backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.pill,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  highlightText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  scriptCard: {
    margin: 16, marginBottom: 8, backgroundColor: colors.surfaceMuted,
    borderRadius: radius.lg, padding: 16,
  },
  scriptHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10,
  },
  scriptTitle: { color: colors.text, fontWeight: '800', fontSize: 16 },
  playBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: 16, paddingVertical: 8,
  },
  playBtnText: { color: '#fff', fontWeight: '800' },
  script: { lineHeight: 23 },
  sentence: { color: colors.textMuted, fontSize: 15 },
  sentenceDone: { color: colors.text },
  viewProduct: { fontWeight: '800', marginTop: 12 },
  qaTitle: {
    color: colors.text, fontWeight: '800', fontSize: 16,
    marginHorizontal: 16, marginTop: 8,
  },
  chipsRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    marginHorizontal: 16, marginVertical: 10,
  },
  chip: {
    borderWidth: 1, borderRadius: radius.pill,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  chipText: { fontWeight: '700', fontSize: 13 },
  bubbleRow: {
    flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 10,
    alignItems: 'flex-end',
  },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '78%', borderRadius: radius.lg, padding: 12 },
  bubbleAvatar: { backgroundColor: colors.surfaceMuted },
  bubbleUser: { backgroundColor: colors.primary },
  bubbleName: { fontWeight: '800', fontSize: 12, marginBottom: 3 },
  bubbleText: { color: colors.text, lineHeight: 20 },
  bubbleTextUser: { color: '#fff', lineHeight: 20 },
  inputRow: {
    flexDirection: 'row', gap: 8, padding: 12,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  input: {
    flex: 1, backgroundColor: colors.surfaceMuted, borderRadius: radius.pill,
    paddingHorizontal: 16, paddingVertical: 11, color: colors.text,
  },
  sendBtn: {
    borderRadius: radius.pill,
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.5 },
});
