import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AvatarPicker from '../../src/components/AvatarPicker';
import { api, USE_MOCKS, resolveImageUrl } from '../../src/lib/api';
import {
  AVATARS,
  DEFAULT_AVATAR_ID,
  getAvatar,
  isAvatarId,
} from '../../src/lib/avatars';
import { colors, radius } from '../../src/theme';
import type { ProductInput } from '../../src/types';

// Add / edit a seller product. Prices are entered in ₹ and converted to
// paise. Image: expo-image-picker, uploaded to POST /uploads/image in
// real mode (mock mode keeps the local URI). Includes the AI presenter
// picker (avatarId): new products start from the seller's default
// presenter, edits from the product's own. After save, offers a
// "Preview AI Avatar" jump that opens with the chosen presenter.
const rupeesToPaise = (v: string): number =>
  Math.round((parseFloat(v.replace(/[^0-9.]/g, '')) || 0) * 100);
const paiseToRupees = (paise?: number | null): string =>
  paise == null ? '' : String(paise / 100);

export default function ProductEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const isEdit = Boolean(id);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [brand, setBrand] = useState('');
  const [type, setType] = useState('');
  const [category, setCategory] = useState('Electronics');
  const [price, setPrice] = useState('');
  const [compareAt, setCompareAt] = useState('');
  const [stock, setStock] = useState('10');
  const [auctionStart, setAuctionStart] = useState('1');
  const [auctionIncrement, setAuctionIncrement] = useState('50');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string | null>(null);
  const [emmaVideoId, setEmmaVideoId] = useState<string | null>(null);
  const [emmaStatus, setEmmaStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [avatarId, setAvatarId] = useState('emma');
  const [savedAvatarId, setSavedAvatarId] = useState(DEFAULT_AVATAR_ID);
  const [avatarOptions, setAvatarOptions] = useState(AVATARS);
  // Don't let the async seller-default load overwrite a manual pick.
  const avatarTouched = useRef(false);
  const presenter = getAvatar(avatarId);

  // Presenter catalog (API in real mode, local catalog fallback).
  useEffect(() => {
    api
      .getAvatars()
      .then((r) => {
        if (r.items.length) setAvatarOptions(r.items);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (id) return;
    // New product: start from the seller's default presenter.
    api
      .getSellerAvatar()
      .then((r) => {
        if (!avatarTouched.current && r.avatarId) setAvatarId('emma'); // Emma auto-creates the 10-min video
      })
      .catch(() => undefined);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    api
      .getProduct(id)
      .then((p) => {
        if (!p) {
          setError('Product not found.');
          return;
        }
        setTitle(p.title);
        setDescription(p.description);
        setBrand(p.brand ?? '');
        setType(p.type ?? '');
        setCategory(p.category);
        setPrice(paiseToRupees(p.pricePaise));
        setCompareAt(paiseToRupees(p.compareAtPaise));
        setStock(String(p.stock));
        setAuctionStart(paiseToRupees(p.auctionStartPricePaise));
        setAuctionIncrement(paiseToRupees(p.auctionIncrementPaise));
        setImageUri(resolveImageUrl(p.imageUrl ?? p.imageUrls?.[0]));
        setVideoUri(p.videoUrl ?? null);
        if (p.videoUrl) setVideoName('Product video uploaded');
        if (isAvatarId(p.avatarId)) setAvatarId(p.avatarId);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Load failed.'))
      .finally(() => setLoading(false));
  }, [id]);

  const pickImage = async () => {
    setError(null);
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setError('Photo permission is needed to pick a product image.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: [1, 1],
      });
      if (!result.canceled && result.assets[0]) {
        setImageUri(result.assets[0].uri);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Image picker failed.');
    }
  };

  const pickVideo = async () => {
    setError(null);
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setError('Media permission is needed to pick a product video.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]) {
        setVideoUri(result.assets[0].uri);
        setVideoName(result.assets[0].fileName ?? 'Product video selected');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Video picker failed.');
    }
  };

  const save = async () => {
    setError(null);
    if (!title.trim()) return setError('Give your product a title.');
    if (rupeesToPaise(price) <= 0) return setError('Enter a price in ₹.');
    if (!category.trim()) return setError('Enter a category.');
    setSaving(true);
    try {
      let imageUrls: string[] | undefined;
      if (imageUri) {
        // Real mode uploads first (local URIs aren't reachable by buyers);
        // already-hosted URLs pass through. Mock keeps the local URI.
        const isLocal = /^(file:|content:|blob:|data:)/.test(imageUri);
        imageUrls =
          !USE_MOCKS && isLocal
            ? [(await api.uploadImage(imageUri)).url]
            : [imageUri];
      }
      let videoUrl: string | null = videoUri;
      if (videoUri && !USE_MOCKS && /^(file:|content:|blob:|data:)/.test(videoUri)) {
        videoUrl = (await api.uploadVideo(videoUri)).url;
      }
      const input: ProductInput = {
        title: title.trim(),
        description: description.trim(),
        brand: brand.trim() || undefined,
        type: type.trim() || undefined,
        category: category.trim(),
        pricePaise: rupeesToPaise(price),
        compareAtPaise: compareAt ? rupeesToPaise(compareAt) : null,
        stock: Math.max(0, parseInt(stock, 10) || 0),
        imageUrls,
        videoUrl,
        auctionStartPricePaise: auctionStart
          ? rupeesToPaise(auctionStart)
          : null,
        auctionIncrementPaise: auctionIncrement
          ? rupeesToPaise(auctionIncrement)
          : null,
        status: 'ACTIVE',
        avatarId,
      };
      const saved = isEdit
        ? await api.updateProduct(id!, input)
        : await api.createProduct(input);
      setSavedAvatarId(saved.avatarId ?? avatarId);
      // Auto-create Emma's 10-minute explaining video from the uploaded
      // image + video + description and publish it to Home/10-min shows.
      try {
        const emma = await api.createEmmaVideoForProduct({
          ...saved,
          imageUrl: imageUrls?.[0] ?? saved.imageUrl ?? null,
          imageUrls: imageUrls ?? saved.imageUrls,
          videoUrl,
          description: description.trim(),
        });
        setEmmaVideoId(emma.id);
        setEmmaStatus('Emma 10-min video created and published to Home/10-min shows.');
      } catch (e) {
        setEmmaStatus(
          e instanceof Error
            ? `Product saved, but Emma video failed: ${e.message}`
            : 'Product saved, but Emma video creation failed.',
        );
      }
      setSavedId(saved.id);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Save failed. Are you signed in as a seller?',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (savedId) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        <Text style={styles.successEmoji}>🎉</Text>
        <Text style={styles.successTitle}>
          {isEdit ? 'Product updated' : 'Product is live!'}
        </Text>
        <Text style={styles.muted}>
          {title} is now in the Shop.
          {emmaStatus ? `\n${emmaStatus}` : ''}
        </Text>
        {emmaVideoId ? (
          <Pressable
            style={styles.primaryBtn}
            onPress={() =>
              router.push({
                pathname: '/prerecorded/[id]',
                params: { id: emmaVideoId },
              })
            }
          >
            <Text style={styles.primaryBtnText}>Watch Emma 10-min video</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={styles.primaryBtn}
          onPress={() =>
            router.push({
              pathname: '/avatar/[productId]',
              params: { productId: savedId, avatarId: savedAvatarId },
            })
          }
        >
          <Text style={styles.primaryBtnText}>Ask {getAvatar(savedAvatarId).name} about it</Text>
        </Pressable>
        <Pressable
          style={styles.secondaryBtn}
          onPress={() => router.replace('/seller/products')}
        >
          <Text style={styles.secondaryBtnText}>Back to my products</Text>
        </Pressable>
      </View>
    );
  }

  const field = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    opts: {
      placeholder?: string;
      keyboard?: 'default' | 'numeric' | 'decimal-pad';
      multiline?: boolean;
    } = {},
  ) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, opts.multiline && styles.inputMultiline]}
        placeholder={opts.placeholder}
        placeholderTextColor={colors.textFaint}
        value={value}
        onChangeText={onChange}
        keyboardType={opts.keyboard ?? 'default'}
        multiline={opts.multiline}
      />
    </View>
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{isEdit ? 'Edit product' : 'Add product'}</Text>
      <Text style={styles.subtitle}>
        Upload product image + video + description — Emma will auto-create
        her 10-minute explaining video and publish it to Home/10-min shows.
      </Text>

      <Pressable style={styles.imageBox} onPress={pickImage}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.preview} resizeMode="cover" />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Ionicons name="camera-outline" size={34} color={colors.primary} />
            <Text style={styles.imageHint}>Tap to add a product photo</Text>
          </View>
        )}
      </Pressable>
      {imageUri ? (
        <Pressable onPress={() => setImageUri(null)}>
          <Text style={styles.removeImage}>Remove photo</Text>
        </Pressable>
      ) : null}

      <Pressable style={styles.videoBox} onPress={pickVideo}>
        <Ionicons name="videocam-outline" size={30} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.videoTitle}>
            {videoUri ? videoName ?? 'Product video selected' : 'Upload product video'}
          </Text>
          <Text style={styles.videoHint}>
            Emma uses this clip in her 10-min demo chapters. Tap to {videoUri ? 'change' : 'add'}.
          </Text>
        </View>
        <Ionicons name={videoUri ? 'checkmark-circle' : 'add-circle-outline'} size={24} color={colors.primary} />
      </Pressable>
      {videoUri ? (
        <Pressable onPress={() => { setVideoUri(null); setVideoName(null); }}>
          <Text style={styles.removeImage}>Remove product video</Text>
        </Pressable>
      ) : null}

      {field('Title *', title, setTitle, { placeholder: 'e.g. Wireless Earbuds' })}
      {field('Description', description, setDescription, {
        placeholder: 'What makes it great? Emma explains this in her 10-min video.',
        multiline: true,
      })}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>{field('Brand', brand, setBrand, { placeholder: 'SoundWave' })}</View>
        <View style={{ flex: 1 }}>{field('Type', type, setType, { placeholder: 'Earbuds' })}</View>
      </View>
      {field('Category *', category, setCategory, { placeholder: 'Electronics' })}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          {field('Price ₹ *', price, setPrice, { placeholder: '1499', keyboard: 'decimal-pad' })}
        </View>
        <View style={{ flex: 1 }}>
          {field('Compare-at ₹ (MRP)', compareAt, setCompareAt, { placeholder: '4999', keyboard: 'decimal-pad' })}
        </View>
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          {field('Stock', stock, setStock, { placeholder: '10', keyboard: 'numeric' })}
        </View>
        <View style={{ flex: 1 }}>
          {field('Auction start ₹', auctionStart, setAuctionStart, { placeholder: '1', keyboard: 'decimal-pad' })}
        </View>
        <View style={{ flex: 1 }}>
          {field('Bid step ₹', auctionIncrement, setAuctionIncrement, { placeholder: '50', keyboard: 'decimal-pad' })}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>AI presenter for this product</Text>
        <AvatarPicker
          avatars={avatarOptions}
          selectedId={avatarId}
          onSelect={(picked) => {
            avatarTouched.current = true;
            setAvatarId(picked);
          }}
        />
        <Text style={styles.presenterHint}>
          {presenter.accessory} {presenter.name} — {presenter.description}
        </Text>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        style={[styles.primaryBtn, saving && styles.btnDisabled]}
        onPress={save}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.primaryBtnText}>
            {isEdit ? 'Save + recreate Emma 10-min video' : 'Publish + create Emma 10-min video'}
          </Text>
        )}
      </Pressable>
      <Text style={styles.note}>
        {USE_MOCKS
          ? 'Demo mode: product + Emma 10-min video (Emma-style preview, Emma speaks) are saved on this device and published to Home/10-min shows.'
          : 'Image/video upload to the ShopOn API; Emma 10-min video is created via /avatar-videos and published.'}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stateWrap: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.textMuted, marginTop: 4, marginBottom: 16 },
  muted: { color: colors.textMuted, textAlign: 'center' },
  successEmoji: { fontSize: 52 },
  successTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  imageBox: {
    height: 220, borderRadius: radius.lg, overflow: 'hidden',
    backgroundColor: colors.primarySoft, marginBottom: 8,
  },
  preview: { width: '100%', height: '100%' },
  imagePlaceholder: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  imageHint: { color: colors.primaryDark, fontWeight: '700' },
  removeImage: { color: colors.primary, fontWeight: '700', marginBottom: 8 },
  videoBox: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderWidth: 1.5, borderColor: colors.primary, borderStyle: 'dashed',
    backgroundColor: colors.primarySoft, borderRadius: radius.lg,
    padding: 16, marginBottom: 8,
  },
  videoTitle: { color: colors.text, fontWeight: '800' },
  videoHint: { color: colors.textMuted, fontSize: 12, marginTop: 2, lineHeight: 16 },
  field: { marginBottom: 12 },
  label: { color: colors.text, fontWeight: '700', fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: colors.surfaceMuted, borderRadius: radius.md,
    paddingHorizontal: 14, paddingVertical: 12, color: colors.text,
  },
  inputMultiline: { minHeight: 84, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 12 },
  error: { color: colors.primaryDark, fontWeight: '600', marginVertical: 8 },
  primaryBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingVertical: 16, alignItems: 'center', marginTop: 8, width: '100%',
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondaryBtn: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingVertical: 14, alignItems: 'center', width: '100%',
  },
  secondaryBtnText: { color: colors.text, fontWeight: '700' },
  btnDisabled: { opacity: 0.5 },
  note: { color: colors.textFaint, fontSize: 12, marginTop: 12, textAlign: 'center' },
  presenterHint: { color: colors.textMuted, fontSize: 13, marginTop: 6, lineHeight: 18 },
});
