import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EXPRESSION_META } from '../lib/avatarLive';
import type { LiveAvatarHost as HostState } from '../lib/useLiveAvatarHost';
import type { AvatarPersona } from '../types';
import AnimatedAvatar from './AnimatedAvatar';

// Real-time AI live-selling host card for the live room: realistic
// human portrait presenter with lip-sync, live caption of what the avatar is
// saying, expression chip, and voice controls (mute / replay /
// speed). The host reacts to bids, offers, countdown and chat
// questions via useLiveAvatarHost.

export default function LiveAvatarHost({
  persona,
  host,
  onAskPress,
}: {
  persona: AvatarPersona;
  host: HostState;
  onAskPress: () => void;
}) {
  const meta = EXPRESSION_META[host.expression];
  return (
    <View style={styles.card}>
      <AnimatedAvatar
        persona={persona}
        size={104}
        speaking={host.speaking}
        expression={host.expression}
        mouthLevel={host.mouthLevel}
        mouthWidth={host.mouthWidth}
      />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.name}>
            {persona.accessory} {persona.name}
          </Text>
          <View style={[styles.livePill, { backgroundColor: persona.colors.primary }]}>
            <Text style={styles.livePillText}>
              ● AI LIVE HOST{host.asking ? ' · answering…' : ''}
            </Text>
          </View>
          <Text style={styles.expressionChip}>
            {meta.emoji} {meta.label}
          </Text>
        </View>
        <Text style={styles.caption} numberOfLines={3}>
          {host.caption || persona.greeting}
        </Text>
        <View style={styles.controls}>
          <Pressable
            style={styles.controlBtn}
            onPress={host.toggleMute}
            accessibilityLabel={host.muted ? 'Unmute avatar voice' : 'Mute avatar voice'}
          >
            <Ionicons
              name={host.muted ? 'volume-mute' : 'volume-high'}
              size={15}
              color="#fff"
            />
            <Text style={styles.controlText}>{host.muted ? 'Muted' : 'Voice on'}</Text>
          </Pressable>
          <Pressable
            style={styles.controlBtn}
            onPress={host.replay}
            accessibilityLabel="Replay avatar speech"
          >
            <Ionicons name="refresh" size={15} color="#fff" />
            <Text style={styles.controlText}>Replay</Text>
          </Pressable>
          <Pressable
            style={styles.controlBtn}
            onPress={host.cycleSpeed}
            accessibilityLabel="Change avatar speaking speed"
          >
            <Ionicons name="speedometer" size={15} color="#fff" />
            <Text style={styles.controlText}>{host.speed}×</Text>
          </Pressable>
          <Pressable
            style={[styles.askBtn, { backgroundColor: persona.colors.primary }]}
            onPress={onAskPress}
          >
            <Text style={styles.askBtnText}>Ask {persona.name}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: '#1c1424',
    borderWidth: 1,
    borderColor: '#f4005f55',
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
  },
  body: { flex: 1, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { color: '#fff', fontWeight: '800', fontSize: 16 },
  livePill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  livePillText: { color: '#fff', fontWeight: '800', fontSize: 10 },
  expressionChip: { color: '#fda4af', fontWeight: '700', fontSize: 12 },
  caption: { color: '#f3f4f6', fontSize: 13.5, lineHeight: 19, minHeight: 38 },
  controls: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
  controlBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#2b2138', borderRadius: 999,
    paddingHorizontal: 10, paddingVertical: 6,
  },
  controlText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  askBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  askBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
