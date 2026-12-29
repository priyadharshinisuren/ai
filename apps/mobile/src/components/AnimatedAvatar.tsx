import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getAvatarMouthAnchor, getAvatarPortrait } from '../lib/avatars';
import EmmaFaceOverlay from './EmmaFaceOverlay';
import type { AvatarExpression } from '../lib/avatarLive';
import { radius } from '../theme';
import type { AvatarPersona } from '../types';

// AI presenter face. Aria/Kabir/Meera/Sana render as realistic human
// portrait presenters (bundled photos, subtle life-like motion:
// Ken Burns zoom/pan, gentle sway, speaking glow ring, expression
// badge and a small lip-sync overlay on the lips). Pip keeps the
// expressive cartoon mascot drawn with plain Views. Works on web +
// native; portraits are bundled so mock mode works standalone.
//
// Facial expressions (idle/happy/excited/surprised/thinking/speaking)
// drive eyebrows, eye size/shape + pupil direction, cheeks, mouth
// shape, head tilt/bob speed and hand gestures. While `speaking`,
// the mouth lip-syncs: pass mouthLevel/mouthWidth from
// useAvatarSpeech for syllable-timed movement, or omit them for the
// built-in flap fallback. Set animated={false} for static minis
// (picker cards, chat bubbles) — the expression still renders.

const EXPRESSION_EMOJI: Partial<Record<AvatarExpression, string>> = {
  happy: '💖',
  excited: '🎉',
  surprised: '😮',
  thinking: '🤔',
};


const EXPRESSION_GLOW: Record<AvatarExpression, string> = {
  idle: '#f9a8d4',
  happy: '#f472b6',
  excited: '#f4005f',
  surprised: '#f59e0b',
  thinking: '#38bdf8',
  speaking: '#fb7185',
};

/**
 * Realistic human portrait presenter. The photo itself is still, so
 * life comes from motion around it: slow Ken Burns zoom/pan, gentle
 * head sway, a pulsing glow ring while speaking, expression badge,
 * and a small, natural lip-sync overlay on the mouth driven by the
 * speech engine's mouthLevel/mouthWidth (flap fallback included).
 * No fake eyelids are drawn on the photo.
 */
function PortraitAvatar({
  persona,
  portrait,
  size,
  speaking,
  animated,
  halo,
  expression,
  mouthLevel,
  mouthWidth,
}: {
  persona: AvatarPersona;
  portrait: number;
  size: number;
  speaking: boolean;
  animated: boolean;
  halo: boolean;
  expression: AvatarExpression;
  mouthLevel?: number;
  mouthWidth?: number;
}) {
  const zoom = useRef(new Animated.Value(0)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const flap = useRef(new Animated.Value(0.25)).current;
  const face: AvatarExpression =
    speaking && expression === 'idle' ? 'speaking' : expression;
  const anchor = getAvatarMouthAnchor(persona.id);
  const frameRadius = size >= 56 ? Math.min(24, size * 0.18) : radius.pill;

  useEffect(() => {
    if (!animated) return;
    const lively = face === 'excited' || face === 'speaking';
    const zoomLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(zoom, {
          toValue: 1,
          duration: lively ? 5200 : 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(zoom, {
          toValue: 0,
          duration: lively ? 5200 : 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, {
          toValue: 1,
          duration: lively ? 1500 : 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(sway, {
          toValue: -1,
          duration: lively ? 1500 : 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(sway, {
          toValue: 0,
          duration: lively ? 1100 : 2000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    zoomLoop.start();
    swayLoop.start();
    return () => {
      zoomLoop.stop();
      swayLoop.stop();
    };
  }, [animated, zoom, sway, face]);

  // Speaking glow ring pulse.
  useEffect(() => {
    if (!speaking || !animated) {
      ring.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ring, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.timing(ring, { toValue: 0, duration: 520, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [speaking, animated, ring]);

  // Built-in mouth flap, only when no lip-sync level is supplied.
  useEffect(() => {
    if (!speaking || mouthLevel !== undefined) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(flap, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.timing(flap, { toValue: 0.3, duration: 130, useNativeDriver: true }),
        Animated.timing(flap, { toValue: 0.75, duration: 110, useNativeDriver: true }),
        Animated.timing(flap, { toValue: 0.35, duration: 110, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [speaking, mouthLevel, flap]);

  const scale = zoom.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.12] });
  const panY = zoom.interpolate({
    inputRange: [0, 1],
    outputRange: [size * 0.012, -size * 0.018],
  });
  const swayDeg = sway.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-0.7deg', '0.7deg'],
  });
  const swayX = sway.interpolate({
    inputRange: [-1, 1],
    outputRange: [-size * 0.006, size * 0.006],
  });
  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
  const glow = EXPRESSION_GLOW[face];
  const expressionEmoji = EXPRESSION_EMOJI[face];
  const mouthW = size * anchor.w * (mouthWidth ?? 0.92);
  const mouthH = Math.max(3, size * 0.045);

  return (
    <View
      accessibilityLabel={`${persona.name}, ${persona.label}, ${face}`}
      style={
        halo
          ? {
              width: size * 1.16,
              height: size * 1.16,
              borderRadius: frameRadius + 10,
              backgroundColor: `${glow}33`,
              alignItems: 'center',
              justifyContent: 'center',
            }
          : undefined
      }
    >
      <View>
        {/* Speaking glow ring */}
        {speaking && animated ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: -4,
              left: -4,
              width: size + 8,
              height: size + 8,
              borderRadius: frameRadius + 4,
              borderWidth: 3,
              borderColor: glow,
              opacity: ringOpacity,
              transform: [{ scale: ringScale }],
            }}
          />
        ) : null}
        <View
          style={{
            width: size,
            height: size,
            borderRadius: frameRadius,
            overflow: 'hidden',
            borderWidth: speaking ? 2.5 : 1.5,
            borderColor: speaking ? glow : `${persona.colors.primary}66`,
            backgroundColor: '#fde7f0',
          }}
        >
          <Animated.View
            style={{
              width: size,
              height: size,
              transform: animated
                ? [
                    { scale },
                    { translateY: panY },
                    { translateX: swayX },
                    { rotate: swayDeg },
                  ]
                : [{ scale: 1.05 }],
            }}
          >
            <Image
              source={portrait}
              resizeMode="cover"
              style={{ width: size, height: size }}
              accessibilityLabel={`${persona.name} portrait`}
            />
            {/* Emma: full lip-sync + expressions overlay (v0.3.5) */}
            {persona.id === 'emma' && size >= 64 ? (
              <EmmaFaceOverlay
                width={size}
                height={size}
                speaking={speaking}
                mouthLevel={mouthLevel ?? 0.55}
                mouthWidth={mouthWidth ?? 0.92}
                expression={face}
              />
            ) : speaking && size >= 64 ? (
              <Animated.View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: anchor.x * size - mouthW / 2,
                  top: anchor.y * size - mouthH / 2,
                  width: mouthW,
                  height: mouthH,
                  borderRadius: radius.pill,
                  backgroundColor: 'rgba(96, 22, 38, 0.62)',
                  transform: [
                    {
                      scaleY:
                        mouthLevel !== undefined
                          ? Math.max(0.18, Math.min(1.15, mouthLevel))
                          : flap,
                    },
                  ],
                }}
              />
            ) : null}
          </Animated.View>
        </View>
        {/* Accessory badge */}
        {size >= 44 ? (
          <View
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              width: Math.max(18, size * 0.26),
              height: Math.max(18, size * 0.26),
              borderRadius: radius.pill,
              backgroundColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#000',
              shadowOpacity: 0.15,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 2 },
              elevation: 3,
            }}
          >
            <Text style={{ fontSize: Math.max(10, size * 0.14) }}>
              {persona.accessory}
            </Text>
          </View>
        ) : null}
        {/* Expression badge */}
        {expressionEmoji && size >= 64 ? (
          <View
            style={{
              position: 'absolute',
              top: -4,
              left: -4,
              width: Math.max(18, size * 0.24),
              height: Math.max(18, size * 0.24),
              borderRadius: radius.pill,
              backgroundColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#000',
              shadowOpacity: 0.15,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 2 },
              elevation: 3,
            }}
          >
            <Text style={{ fontSize: Math.max(10, size * 0.13) }}>
              {expressionEmoji}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default function AnimatedAvatar(props: {
  persona: AvatarPersona;
  size?: number;
  speaking?: boolean;
  animated?: boolean;
  halo?: boolean;
  expression?: AvatarExpression;
  mouthLevel?: number;
  mouthWidth?: number;
}) {
  const portrait = getAvatarPortrait(props.persona.id);
  if (portrait) {
    return (
      <PortraitAvatar
        persona={props.persona}
        portrait={portrait}
        size={props.size ?? 140}
        speaking={props.speaking ?? false}
        animated={props.animated ?? true}
        halo={props.halo ?? true}
        expression={props.expression ?? 'idle'}
        mouthLevel={props.mouthLevel}
        mouthWidth={props.mouthWidth}
      />
    );
  }
  return <CartoonAvatar {...props} />;
}

function CartoonAvatar({

  persona,
  size = 140,
  speaking = false,
  animated = true,
  halo = true,
  expression = 'idle',
  mouthLevel,
  mouthWidth,
}: {
  persona: AvatarPersona;
  size?: number;
  speaking?: boolean;
  animated?: boolean;
  halo?: boolean;
  expression?: AvatarExpression;
  /** 0–1 mouth openness from the speech engine (lip-sync). */
  mouthLevel?: number;
  /** Mouth width factor from the speech engine (round vowels pucker). */
  mouthWidth?: number;
}) {
  const bob = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const flap = useRef(new Animated.Value(0.25)).current;
  const blink = useRef(new Animated.Value(1)).current;
  const tilt = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const look = persona.look ?? {
    hairStyle: 'long' as const,
    hairColor: '#3b1030',
    skinTone: '#ffe0cc',
  };
  const s = size / 140; // scale factor vs the original 140px stage face
  const face: AvatarExpression = speaking && expression === 'idle'
    ? 'speaking'
    : expression;

  // Bob + halo pulse; excited/speaking bounce faster and higher.
  useEffect(() => {
    if (!animated) return;
    const lively = face === 'excited' || face === 'speaking';
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, {
          toValue: (lively ? -11 : -7) * s,
          duration: lively ? 620 : 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bob, {
          toValue: 0,
          duration: lively ? 620 : 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.06, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      ]),
    );
    const waveLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 380, useNativeDriver: true }),
        Animated.timing(wave, { toValue: 0, duration: 380, useNativeDriver: true }),
      ]),
    );
    bobLoop.start();
    pulseLoop.start();
    if (face === 'excited' || face === 'speaking' || face === 'happy') {
      waveLoop.start();
    }
    const blinkTimer = setInterval(
      () => {
        Animated.sequence([
          Animated.timing(blink, { toValue: 0.08, duration: 70, useNativeDriver: true }),
          Animated.timing(blink, { toValue: 1, duration: 110, useNativeDriver: true }),
        ]).start();
      },
      face === 'thinking' ? 4200 : 3000,
    );
    return () => {
      bobLoop.stop();
      pulseLoop.stop();
      waveLoop.stop();
      clearInterval(blinkTimer);
    };
  }, [animated, bob, pulse, blink, wave, s, face]);

  // Head tilt per expression (thinking cocks to one side, surprised
  // pops back, excited leans in).
  useEffect(() => {
    const target =
      face === 'thinking' ? 7 : face === 'surprised' ? -4 : face === 'excited' ? 3 : 0;
    Animated.spring(tilt, {
      toValue: target,
      friction: 6,
      tension: 90,
      useNativeDriver: true,
    }).start();
  }, [face, tilt]);

  // Built-in mouth flap, only when no lip-sync level is supplied.
  useEffect(() => {
    if (!speaking || mouthLevel !== undefined) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(flap, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.timing(flap, { toValue: 0.3, duration: 130, useNativeDriver: true }),
        Animated.timing(flap, { toValue: 0.75, duration: 110, useNativeDriver: true }),
        Animated.timing(flap, { toValue: 0.35, duration: 110, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [speaking, mouthLevel, flap]);

  // --- Expression geometry -------------------------------------------
  const browLift =
    face === 'surprised' ? -7 : face === 'excited' ? -5 : face === 'happy' ? -3 : 0;
  const browTiltL = face === 'thinking' ? -14 : face === 'surprised' ? -8 : 0;
  const browTiltR = face === 'thinking' ? 10 : face === 'surprised' ? 8 : 0;
  const eyeScaleY =
    face === 'happy' ? 0.55 : face === 'surprised' ? 1.3 : face === 'excited' ? 1.15 : 1;
  const pupilDx = face === 'thinking' ? 4 : 0;
  const pupilDy = face === 'thinking' ? -3 : face === 'surprised' ? -1 : 0;
  const cheekOpacity =
    face === 'happy' || face === 'excited' ? 0.85 : face === 'surprised' ? 0.35 : 0.55;
  const handWaveY = wave.interpolate({ inputRange: [0, 1], outputRange: [0, -10 * s] });
  const handWaveRot = wave.interpolate({
    inputRange: [0, 1],
    outputRange: ['-12deg', '18deg'],
  });
  const tiltDeg = tilt.interpolate({
    inputRange: [-10, 10],
    outputRange: ['-10deg', '10deg'],
  });

  const eye = (side: 'left' | 'right') => (
    <View
      style={{
        width: (look.mascot ? 20 : 17) * s,
        height: (look.mascot ? 24 : 21) * s,
        borderRadius: 10 * s,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        transform: [{ scaleY: eyeScaleY }],
      }}
    >
      <Animated.View
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          transform: [
            { scaleY: blink },
            { translateX: pupilDx * s * (side === 'left' ? 1 : 1) },
            { translateY: pupilDy * s },
          ],
        }}
      >
        <View
          style={{
            width: (look.mascot ? 11 : 9) * s,
            height: (look.mascot ? 14 : 12) * s,
            borderRadius: 6 * s,
            backgroundColor: '#241423',
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: 1.5 * s,
            right: 1.5 * s,
            width: 3.5 * s,
            height: 3.5 * s,
            borderRadius: radius.pill,
            backgroundColor: '#fff',
          }}
        />
      </Animated.View>
      {/* Eyelid line for happy smiling eyes */}
      {face === 'happy' ? (
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            width: '100%',
            height: 5 * s,
            backgroundColor: look.skinTone,
          }}
        />
      ) : null}
    </View>
  );

  const brow = (rotate: number) => (
    <View
      style={{
        width: 24 * s,
        height: Math.max(2, 4.5 * s),
        borderRadius: radius.pill,
        backgroundColor: look.hairColor,
        transform: [
          { translateY: browLift * s },
          { rotate: `${rotate}deg` },
        ],
      }}
    />
  );

  // Mouth: lip-sync oval while speaking; expression shape otherwise.
  const mouth = speaking ? (
    <Animated.View
      style={{
        width: (look.mascot ? 26 : 32) * s * (mouthWidth ?? 0.9),
        height: 19 * s,
        borderRadius: 11 * s,
        marginTop: 6 * s,
        backgroundColor: '#7c103f',
        alignItems: 'center',
        overflow: 'hidden',
        transform: [
          {
            scaleY:
              mouthLevel !== undefined
                ? Math.max(0.14, Math.min(1, mouthLevel))
                : flap,
          },
        ],
      }}
    >
      {/* Teeth + tongue read clearly at stage size */}
      <View
        style={{
          width: '78%',
          height: 5 * s,
          borderBottomLeftRadius: 4 * s,
          borderBottomRightRadius: 4 * s,
          backgroundColor: '#fff',
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: -3 * s,
          width: '62%',
          height: 9 * s,
          borderRadius: radius.pill,
          backgroundColor: '#f472b6',
        }}
      />
    </Animated.View>
  ) : face === 'surprised' ? (
    <View
      style={{
        width: 16 * s, height: 20 * s, borderRadius: 10 * s,
        marginTop: 6 * s, backgroundColor: '#7c103f',
      }}
    />
  ) : face === 'thinking' ? (
    <View
      style={{
        width: 20 * s, height: Math.max(2, 4 * s), borderRadius: radius.pill,
        marginTop: 13 * s, marginLeft: 10 * s, backgroundColor: '#7c103f',
        transform: [{ rotate: '-8deg' }],
      }}
    />
  ) : face === 'excited' ? (
    <View
      style={{
        width: 38 * s, height: 22 * s, marginTop: 5 * s,
        borderBottomLeftRadius: 20 * s, borderBottomRightRadius: 20 * s,
        backgroundColor: '#7c103f', alignItems: 'center', overflow: 'hidden',
      }}
    >
      <View style={{ width: '82%', height: 6 * s, backgroundColor: '#fff' }} />
      <View
        style={{
          position: 'absolute', bottom: -4 * s, width: '60%', height: 11 * s,
          borderRadius: radius.pill, backgroundColor: '#f472b6',
        }}
      />
    </View>
  ) : (
    // Idle / happy smile arc
    <View
      style={{
        width: (face === 'happy' ? 36 : 30) * s,
        height: (face === 'happy' ? 19 : 15) * s,
        marginTop: 4 * s,
        borderBottomWidth: Math.max(2, 4.5 * s),
        borderLeftWidth: Math.max(1.5, 3 * s),
        borderRightWidth: Math.max(1.5, 3 * s),
        borderColor: '#7c103f',
        borderBottomLeftRadius: 20 * s,
        borderBottomRightRadius: 20 * s,
      }}
    />
  );

  const faceView = (
    <LinearGradient
      colors={[persona.colors.primary, persona.colors.secondary]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {/* Mascot ears */}
      {look.mascot ? (
        <>
          <View
            style={[
              styles.ear,
              {
                width: 34 * s, height: 34 * s, top: 6 * s, left: 12 * s,
                backgroundColor: persona.colors.secondary,
              },
            ]}
          />
          <View
            style={[
              styles.ear,
              {
                width: 34 * s, height: 34 * s, top: 6 * s, right: 12 * s,
                backgroundColor: persona.colors.secondary,
              },
            ]}
          />
        </>
      ) : null}

      {/* Sparkles when excited */}
      {face === 'excited' && animated ? (
        <>
          <Text style={[styles.sparkle, { top: 14 * s, left: 16 * s, fontSize: 18 * s }]}>✨</Text>
          <Text style={[styles.sparkle, { top: 30 * s, right: 14 * s, fontSize: 14 * s }]}>✨</Text>
          <Text style={[styles.sparkle, { bottom: 34 * s, left: 10 * s, fontSize: 13 * s }]}>⭐</Text>
        </>
      ) : null}

      <Animated.View style={{ transform: [{ rotate: animated ? tiltDeg : '0deg' }] }}>
        {/* Skin-tone face */}
        <View
          style={{
            width: size * 0.78,
            height: size * 0.82,
            borderRadius: radius.pill,
            backgroundColor: look.skinTone,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {/* Hair variants */}
          {look.hairStyle === 'long' ? (
            <>
              <View
                style={{
                  position: 'absolute', top: -30 * s, width: 130 * s,
                  height: 68 * s, borderRadius: radius.pill,
                  backgroundColor: look.hairColor,
                }}
              />
              <View
                style={{
                  position: 'absolute', top: 18 * s, left: -6 * s,
                  width: 22 * s, height: 84 * s, borderRadius: radius.pill,
                  backgroundColor: look.hairColor,
                }}
              />
              <View
                style={{
                  position: 'absolute', top: 18 * s, right: -6 * s,
                  width: 22 * s, height: 84 * s, borderRadius: radius.pill,
                  backgroundColor: look.hairColor,
                }}
              />
            </>
          ) : look.hairStyle === 'short' ? (
            <View
              style={{
                position: 'absolute', top: -38 * s, width: 124 * s,
                height: 62 * s, borderRadius: radius.pill,
                backgroundColor: look.hairColor,
              }}
            />
          ) : look.hairStyle === 'bun' ? (
            <View
              style={{
                position: 'absolute', top: -34 * s, width: 126 * s,
                height: 64 * s, borderRadius: radius.pill,
                backgroundColor: look.hairColor,
              }}
            />
          ) : null}

          {/* Eyebrows */}
          <View style={{ flexDirection: 'row', gap: 26 * s, marginTop: 16 * s }}>
            {brow(browTiltL)}
            {brow(browTiltR)}
          </View>

          {/* Eyes */}
          <View style={{ flexDirection: 'row', gap: 30 * s, marginTop: 6 * s }}>
            {eye('left')}
            {eye('right')}
          </View>

          {/* Glasses (Meera) */}
          {look.glasses ? (
            <View
              style={{
                position: 'absolute',
                top: size * 0.82 * 0.36,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  width: 36 * s, height: 30 * s, borderRadius: 10 * s,
                  borderWidth: Math.max(1.5, 2.5 * s), borderColor: '#374151',
                }}
              />
              <View style={{ width: 12 * s, height: Math.max(1.5, 2.5 * s), backgroundColor: '#374151' }} />
              <View
                style={{
                  width: 36 * s, height: 30 * s, borderRadius: 10 * s,
                  borderWidth: Math.max(1.5, 2.5 * s), borderColor: '#374151',
                }}
              />
            </View>
          ) : null}

          {/* Nose */}
          <View
            style={{
              width: 8 * s, height: 10 * s, marginTop: 3 * s,
              borderRightWidth: Math.max(1.5, 2.5 * s),
              borderBottomWidth: Math.max(1.5, 2.5 * s),
              borderColor: 'rgba(124,45,18,0.45)',
              borderBottomRightRadius: 6 * s,
            }}
          />

          {/* Cheeks */}
          <View
            style={{
              position: 'absolute',
              top: size * 0.82 * 0.58,
              flexDirection: 'row',
              gap: 52 * s,
            }}
          >
            <View
              style={{
                width: 21 * s, height: 12 * s, borderRadius: radius.pill,
                backgroundColor: `rgba(244,114,182,${cheekOpacity})`,
              }}
            />
            <View
              style={{
                width: 21 * s, height: 12 * s, borderRadius: radius.pill,
                backgroundColor: `rgba(244,114,182,${cheekOpacity})`,
              }}
            />
          </View>

          {mouth}

          {/* Outfit / shoulders */}
          <View
            style={{
              position: 'absolute',
              bottom: -14 * s,
              width: size * 0.78,
              height: 34 * s,
              borderTopLeftRadius: 40 * s,
              borderTopRightRadius: 40 * s,
              backgroundColor: persona.colors.primary,
              alignItems: 'center',
            }}
          >
            {/* Collar */}
            <View
              style={{
                width: 30 * s, height: 16 * s,
                borderBottomLeftRadius: 16 * s, borderBottomRightRadius: 16 * s,
                backgroundColor: look.skinTone,
              }}
            />
            <Text style={{ fontSize: 13 * s, marginTop: 1 * s }}>
              {persona.accessory}
            </Text>
          </View>

          {/* Thinking hand at chin */}
          {face === 'thinking' ? (
            <View
              style={{
                position: 'absolute',
                bottom: 26 * s,
                right: 22 * s,
                width: 20 * s, height: 20 * s, borderRadius: radius.pill,
                backgroundColor: look.skinTone,
                borderWidth: Math.max(1, 1.5 * s),
                borderColor: 'rgba(124,45,18,0.25)',
              }}
            />
          ) : null}
        </View>
      </Animated.View>

      {/* Gesturing hands (wave/present while lively) */}
      {animated && size >= 64 ? (
        <>
          <Animated.View
            style={{
              position: 'absolute',
              bottom: 18 * s,
              left: 8 * s,
              width: 22 * s, height: 22 * s, borderRadius: radius.pill,
              backgroundColor: look.skinTone,
              borderWidth: Math.max(1, 1.5 * s),
              borderColor: 'rgba(124,45,18,0.25)',
              transform: [
                { translateY: face === 'thinking' ? 6 * s : handWaveY },
                { rotate: handWaveRot },
              ],
            }}
          />
          <Animated.View
            style={{
              position: 'absolute',
              bottom: 18 * s,
              right: 8 * s,
              width: 22 * s, height: 22 * s, borderRadius: radius.pill,
              backgroundColor: look.skinTone,
              borderWidth: Math.max(1, 1.5 * s),
              borderColor: 'rgba(124,45,18,0.25)',
              transform: [
                { translateY: face === 'thinking' ? 6 * s : handWaveY },
                { rotate: handWaveRot },
              ],
            }}
          />
        </>
      ) : null}

      {/* Bun sits above the face circle */}
      {look.hairStyle === 'bun' ? (
        <View
          style={{
            position: 'absolute', top: 2 * s,
            width: 34 * s, height: 34 * s, borderRadius: radius.pill,
            backgroundColor: look.hairColor,
          }}
        />
      ) : null}
    </LinearGradient>
  );

  const expressionEmoji = EXPRESSION_EMOJI[face];

  return (
    <Animated.View
      style={{ transform: [{ translateY: animated ? bob : 0 }] }}
      accessibilityLabel={`${persona.name}, ${persona.label}, ${face}`}
    >
      <Animated.View
        style={[
          halo && {
            width: size * 1.2,
            height: size * 1.2,
            borderRadius: radius.pill,
            // 6-digit hex + alpha; persona colors are always hex.
            backgroundColor: `${persona.colors.primary}40`,
            alignItems: 'center',
            justifyContent: 'center',
          },
          { transform: [{ scale: animated ? pulse : 1 }] },
        ]}
      >
        <View>
          {faceView}
          {/* Accessory badge */}
          <View
            style={{
              position: 'absolute',
              top: -4 * s,
              right: -4 * s,
              width: Math.max(18, 40 * s),
              height: Math.max(18, 40 * s),
              borderRadius: radius.pill,
              backgroundColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#000',
              shadowOpacity: 0.15,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 2 },
              elevation: 3,
            }}
          >
            <Text style={{ fontSize: Math.max(10, 21 * s) }}>
              {persona.accessory}
            </Text>
          </View>
          {/* Expression bubble */}
          {expressionEmoji && size >= 64 ? (
            <View
              style={{
                position: 'absolute',
                top: -4 * s,
                left: -4 * s,
                width: Math.max(18, 36 * s),
                height: Math.max(18, 36 * s),
                borderRadius: radius.pill,
                backgroundColor: '#fff',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#000',
                shadowOpacity: 0.15,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 2 },
                elevation: 3,
              }}
            >
              <Text style={{ fontSize: Math.max(10, 19 * s) }}>
                {expressionEmoji}
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ear: { position: 'absolute', borderRadius: radius.pill },
  sparkle: { position: 'absolute' },
});
