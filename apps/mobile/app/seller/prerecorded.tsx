import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AvatarPicker from '../../src/components/AvatarPicker';
import { api, USE_MOCKS } from '../../src/lib/api';
import {
  build10MinuteScript,
  chaptersFromScript,
  formatTimecode,
  parseTimecode,
} from '../../src/lib/prerecorded';
import { colors, radius } from '../../src/theme';
import {
  formatINR,
  type AvatarProviderStatus,
  type AvatarVideoChapter,
  type PrerecordedAvatarVideo,
  type Product,
} from '../../src/types';

// Seller flow: add a PRE-RECORDED 10-minute avatar explaining video.
// 1) Pick/upload an MP4 (recorded camera video, or a render from
//    Nuance Labs / HeyGen / D-ID / Tavus) or paste a hosted URL.
// 2) Choose products + avatar; generate the 10-minute script.
// 3) Edit chapters (timestamp + title + product) so the Buy Now
//    card switches while the video plays. Publish + preview.

export default function SellerPrerecordedScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [videos, setVideos] = useState<PrerecordedAvatarVideo[]>([]);
  const [providerStatus, setProviderStatus] =
    useState<AvatarProviderStatus | null>(null);

  const [title, setTitle] = useState('10-minute product explaining video');
  const [videoUrl, setVideoUrl] = useState('');
  const [duration, setDuration] = useState('10:00');
  const [avatarId, setAvatarId] = useState('emma');
  const [provider, setProvider] =
    useState<PrerecordedAvatarVideo['provider']>('nuance');
  const [chapters, setChapters] = useState<AvatarVideoChapter[]>([]);
  const [scriptText, setScriptText] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [page, list, status] = await Promise.all([
        api.getProducts({ limit: 50 }),
        api.listPrerecordedVideos().catch(() => []),
        api.getAvatarProviderStatus().catch(() => null),
      ]);
      setProducts(page.items);
      setSelectedIds(page.items.slice(0, 3).map((p) => p.id));
      setVideos(list);
      setProviderStatus(status);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedProducts = products.filter((p) => selectedIds.includes(p.id));

  const pickVideo = async () => {
    setError(null);
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setError('Media permission is needed to pick your video.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        quality: 1,
      });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) {
        setVideoUrl(asset.uri);
        if (asset.duration) {
          setDuration(formatTimecode(Math.round(asset.duration / 1000)));
        }
        setNotice(
          'Video selected. It uploads when you publish (real mode).',
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Video picker failed.');
    }
  };

  const generateScript = async () => {
    setError(null);
    try {
      const result = await api.get15MinuteScript(selectedIds, 'LIVE10');
      setChapters(result.chapters);
      setScriptText(
        result.script
          .map(
            (s) =>
              `[${formatTimecode(s.startSeconds)}–${formatTimecode(s.endSeconds)}] ${s.title}\n${s.script}`,
          )
          .join('\n\n'),
      );
      setNotice(
        '10-minute script ready. Paste it into Nuance Labs / your avatar tool, record the video, then upload the MP4 here.',
      );
    } catch {
      // Offline/local fallback so the seller is never blocked.
      const script = build10MinuteScript(selectedProducts, avatarId, 'LIVE10');
      setChapters(chaptersFromScript(script));
      setScriptText(
        script
          .map(
            (s) =>
              `[${formatTimecode(s.startSeconds)}–${formatTimecode(s.endSeconds)}] ${s.title}\n${s.script}`,
          )
          .join('\n\n'),
      );
    }
  };

  const addChapter = () => {
    setChapters((prev) => [
      ...prev,
      {
        startSeconds: prev.length
          ? Math.min(899, prev[prev.length - 1].startSeconds + 120)
          : 0,
        title: 'New chapter',
        productId: selectedIds[0] ?? null,
        script: '',
      },
    ]);
  };

  const publish = async () => {
    setError(null);
    setNotice(null);
    if (!title.trim()) return setError('Give your video a title.');
    if (selectedIds.length === 0) {
      return setError('Select at least one product for the video.');
    }
    const durationSeconds = parseTimecode(duration) ?? 600;
    const script = build10MinuteScript(selectedProducts, avatarId, 'LIVE10');
    setSaving(true);
    try {
      const created = await api.createPrerecordedVideo({
        title: title.trim(),
        videoUrl: videoUrl.trim() || null,
        posterUrl: null,
        durationSeconds,
        avatarId,
        provider: videoUrl.trim() ? provider : 'portrait',
        chapters: chapters.length ? chapters : chaptersFromScript(script),
        script,
        productIds: selectedIds,
        status: 'PUBLISHED',
      });
      setNotice(
        created.videoUrl
          ? 'Published! Buyers can watch your 10-minute avatar video.'
          : 'Saved as demo poster video. Add an MP4 URL/file for real playback.',
      );
      await load();
      router.push({
        pathname: '/prerecorded/[id]',
        params: { id: created.id },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Publish failed.');
    } finally {
      setSaving(false);
    }
  };

  const testNuance = async () => {
    setError(null);
    setNotice(null);
    try {
      const result = await api.mintNuanceSession({
        productIds: selectedIds,
        offerCode: 'LIVE10',
      });
      setNotice(
        result.configured
          ? `Nuance Labs session token minted (persona ${result.personaId}). Next: join the LiveKit room to talk with the human avatar and record your 10-minute video.`
          : result.message,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nuance check failed.');
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>10-min avatar video</Text>
      <Text style={styles.body}>
        All pre-recorded videos use the Emma-style host by default (long dark wavy hair, lavender sweater, warm home). The built-in poster is an Emma-style preview, not an actual Nuance Labs recording — replace it with your real Nuance Emma/Nora recording upload. Record
        it with Nuance Labs (human-like avatar), HeyGen/D-ID/Tavus, or
        your camera — then upload the MP4. Buyers see chapters, chat,
        hearts and a Buy Now card that switches per product. It is
        labelled “Pre-recorded avatar video”, never fake live.
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Nuance Labs status</Text>
        <Text style={styles.body}>
          {providerStatus
            ? providerStatus.nuanceConfigured
              ? `Configured ✅ Persona: ${providerStatus.personaId} (English only, preview, AI label may show, ~$0.10/min ≈ $1.00 for 10 min).`
              : `Not configured yet. ${providerStatus.notes}`
            : 'Status unavailable.'}
        </Text>
        <Pressable style={styles.secondaryBtn} onPress={testNuance}>
          <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
          <Text style={styles.secondaryBtnText}>
            Test Nuance Labs connection
          </Text>
        </Pressable>
        <Text style={styles.note}>
          Get access at platform.nuancelabs.ai, create an API key, and
          put AVATAR_PROVIDER=nuance + NUANCE_LABS_API_KEY in
          apps/api/.env only — never in the app or chat.
          {USE_MOCKS ? ' Demo mode uses the portrait presenter.' : ''}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>1 · Your video file</Text>
        <Pressable style={styles.primaryBtn} onPress={pickVideo}>
          <Ionicons name="videocam-outline" size={20} color="#fff" />
          <Text style={styles.primaryBtnText}>Pick 10-min video (MP4)</Text>
        </Pressable>
        <Text style={styles.label}>…or paste hosted video URL</Text>
        <TextInput
          style={styles.input}
          value={videoUrl}
          onChangeText={setVideoUrl}
          placeholder="https://…/avatar-15min.mp4"
          autoCapitalize="none"
        />
        <Text style={styles.label}>Title</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Emma explains…"
        />
        <Text style={styles.label}>Duration (mm:ss)</Text>
        <TextInput
          style={styles.input}
          value={duration}
          onChangeText={setDuration}
          placeholder="10:00"
        />
        <Text style={styles.label}>Made with</Text>
        <View style={styles.chipRow}>
          {(
            ['nuance', 'heygen', 'did', 'tavus', 'upload', 'portrait'] as const
          ).map((p) => (
            <Pressable
              key={p}
              style={[styles.chip, provider === p && styles.chipActive]}
              onPress={() => setProvider(p)}
            >
              <Text
                style={[
                  styles.chipText,
                  provider === p && styles.chipTextActive,
                ]}
              >
                {p === 'nuance' ? 'Nuance Labs' : p}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>2 · Products + presenter</Text>
        {products.slice(0, 12).map((product) => {
          const selected = selectedIds.includes(product.id);
          return (
            <Pressable
              key={product.id}
              style={styles.productRow}
              onPress={() =>
                setSelectedIds((prev) =>
                  selected
                    ? prev.filter((id) => id !== product.id)
                    : [...prev, product.id],
                )
              }
            >
              <Ionicons
                name={selected ? 'checkbox' : 'square-outline'}
                size={22}
                color={colors.primary}
              />
              <Text style={styles.productTitle} numberOfLines={1}>
                {product.emoji ?? '🛍️'} {product.title}
              </Text>
              <Text style={styles.productPrice}>
                {formatINR(product.pricePaise)}
              </Text>
            </Pressable>
          );
        })}
        <AvatarPicker selectedId={avatarId} onSelect={setAvatarId} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>3 · 10-minute script + chapters</Text>
        <Pressable style={styles.secondaryBtn} onPress={generateScript}>
          <Ionicons name="document-text-outline" size={18} color={colors.primary} />
          <Text style={styles.secondaryBtnText}>
            Generate 10-min script
          </Text>
        </Pressable>
        {scriptText ? (
          <TextInput
            style={[styles.input, styles.scriptInput]}
            value={scriptText}
            onChangeText={setScriptText}
            multiline
          />
        ) : null}
        {chapters.map((chapter, index) => (
          <View key={index} style={styles.chapterRow}>
            <TextInput
              style={[styles.input, styles.timeInput]}
              value={formatTimecode(chapter.startSeconds)}
              onChangeText={(text) => {
                const seconds = parseTimecode(text);
                if (seconds === null) return;
                setChapters((prev) =>
                  prev.map((c, i) =>
                    i === index ? { ...c, startSeconds: seconds } : c,
                  ),
                );
              }}
            />
            <TextInput
              style={[styles.input, styles.chapterTitleInput]}
              value={chapter.title}
              onChangeText={(text) =>
                setChapters((prev) =>
                  prev.map((c, i) => (i === index ? { ...c, title: text } : c)),
                )
              }
            />
            <Pressable
              onPress={() =>
                setChapters((prev) => prev.filter((_, i) => i !== index))
              }
              hitSlop={8}
            >
              <Ionicons name="trash-outline" size={20} color={colors.primary} />
            </Pressable>
          </View>
        ))}
        <Pressable style={styles.secondaryBtn} onPress={addChapter}>
          <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
          <Text style={styles.secondaryBtnText}>Add chapter</Text>
        </Pressable>
        <Text style={styles.note}>
          Chapters switch the Buy Now product card while the video
          plays (0:00 intro, 2:00 product 1, 4:00 demo…).
        </Text>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <Pressable
        style={[styles.primaryBtn, saving && styles.disabled]}
        onPress={publish}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="cloud-upload-outline" size={20} color="#fff" />
            <Text style={styles.primaryBtnText}>Publish + preview</Text>
          </>
        )}
      </Pressable>

      <Text style={[styles.cardTitle, { marginTop: 22 }]}>
        Your avatar videos
      </Text>
      {videos.map((video) => (
        <Pressable
          key={video.id}
          style={styles.videoRow}
          onPress={() =>
            router.push({
              pathname: '/prerecorded/[id]',
              params: { id: video.id },
            })
          }
        >
          <Ionicons name="play-circle" size={28} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={1}>
              {video.title}
            </Text>
            <Text style={styles.note}>
              {formatTimecode(video.durationSeconds)} · {video.provider} ·{' '}
              {video.videoUrl ? 'real video' : 'demo poster'}
              {video.isDemo ? ' · DEMO' : ''}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 24, fontWeight: '800', color: colors.text },
  body: { color: colors.textMuted, lineHeight: 20, marginTop: 6 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 14,
    marginTop: 16,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  label: { fontWeight: '700', color: colors.text, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
  },
  scriptInput: { minHeight: 220, textAlignVertical: 'top' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    marginTop: 16,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  secondaryBtnText: { color: colors.primary, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontWeight: '700' },
  chipTextActive: { color: '#fff' },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  productTitle: { flex: 1, color: colors.text, fontWeight: '600' },
  productPrice: { color: colors.primary, fontWeight: '800' },
  chapterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeInput: { width: 76 },
  chapterTitleInput: { flex: 1 },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: '#dc2626', marginTop: 12, fontWeight: '600' },
  notice: { color: colors.success, marginTop: 12, fontWeight: '600' },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
