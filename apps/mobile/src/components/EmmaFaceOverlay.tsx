import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { AvatarExpression } from '../lib/avatarLive';
import {
  EMMA_FACE_TILT_DEG,
  EMMA_LANDMARKS,
  coverRect,
  emmaLipCadence,
  expressionPose,
  landmarkPoint,
  mouthShape,
  visemeForSpeech,
} from '../lib/emmaFace';

// Animated face layer over Emma's realistic portrait (preview mode
// only — never over a real MP4, which has its own lips/expressions).
//
// - Lip-sync: layered mouth (lips, oral cavity, teeth, tongue) on her
//   measured lip landmark, viseme shapes driven by the speech
//   engine's mouthLevel/mouthWidth + the word being spoken. Mouth
//   closes in pauses and whenever speaking stops (pause/mute/leave).
// - Expressions: blinking eyelids, brow lift/tilt and cheek glow per
//   expression (happy/excited/surprised/thinking/...).
// - Landmarks are mapped through the cover-crop rect so the mouth
//   stays on her lips on tall phones, tablets and web alike.

export interface EmmaFaceOverlayProps {
  /** Container (stage) size in px. */
  width: number;
  height: number;
  /** True only while Emma's voice is actually speaking. */
  speaking: boolean;
  mouthLevel: number;
  mouthWidth: number;
  /** Word currently being spoken (caption word), for viseme choice. */
  currentWord?: string;
  expression: AvatarExpression;
}

export default function EmmaFaceOverlay({
  width,
  height,
  speaking,
  mouthLevel,
  mouthWidth,
  currentWord = '',
  expression,
}: EmmaFaceOverlayProps) {
  const rect = useMemo(() => coverRect(width, height), [width, height]);
  const pose = expressionPose(expression);
  // v0.3.5: self-driven cadence so lips move even if TTS boundary
  // callbacks never fire on this device. Tick ~9x/sec while speaking.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!speaking) return;
    const t = setInterval(() => setTick((v) => v + 1), 105);
    return () => clearInterval(t);
  }, [speaking]);
  const cadence = emmaLipCadence(tick, currentWord);
  const propViseme = visemeForSpeech(currentWord, mouthLevel, mouthWidth, speaking);
  const viseme = speaking ? cadence.viseme : propViseme;
  const effectiveLevel = speaking
    ? Math.max(cadence.level, Math.min(mouthLevel, 1.1))
    : 0;
  const shape = mouthShape(viseme, effectiveLevel);

  // Smooth mouth motion between 90ms speech-engine updates.
  const mouthScaleX = useRef(new Animated.Value(shape.scaleX)).current;
  const mouthScaleY = useRef(new Animated.Value(shape.scaleY)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(mouthScaleX, {
        toValue: shape.scaleX * (speaking ? 1 : pose.smileWidth),
        duration: 70,
        useNativeDriver: true,
      }),
      Animated.timing(mouthScaleY, {
        toValue: shape.scaleY,
        duration: 70,
        useNativeDriver: true,
      }),
    ]).start();
  }, [shape.scaleX, shape.scaleY, speaking, pose.smileWidth, mouthScaleX, mouthScaleY]);

  // Blinking eyelids: brief skin-tone lids every ~2.6–4.2s.
  const blink = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          if (cancelled) return;
          Animated.sequence([
            Animated.timing(blink, {
              toValue: 1,
              duration: 65,
              useNativeDriver: true,
            }),
            Animated.timing(blink, {
              toValue: 0,
              duration: 120,
              useNativeDriver: true,
            }),
          ]).start(() => {
            if (!cancelled) schedule();
          });
        },
        1750 + Math.random() * 1300,
      );
    };
    schedule();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [blink]);

  if (width <= 0 || height <= 0) return null;

  const mouth = landmarkPoint(rect, EMMA_LANDMARKS.mouth);
  const eyeL = landmarkPoint(rect, EMMA_LANDMARKS.eyeLeft);
  const eyeR = landmarkPoint(rect, EMMA_LANDMARKS.eyeRight);
  const browL = landmarkPoint(rect, EMMA_LANDMARKS.browLeft);
  const browR = landmarkPoint(rect, EMMA_LANDMARKS.browRight);
  const cheekL = landmarkPoint(rect, EMMA_LANDMARKS.cheekLeft);
  const cheekR = landmarkPoint(rect, EMMA_LANDMARKS.cheekRight);

  const mouthW = rect.width * 0.084;
  const mouthH = rect.height * 0.036;
  const eyeW = rect.width * 0.075;
  const eyeH = rect.height * 0.023;
  const browW = rect.width * 0.055;
  const cheekW = rect.width * 0.08;
  const cheekH = rect.height * 0.035;

  const lid = (eye: { x: number; y: number }) => (
    <Animated.View
      style={[
        styles.lid,
        {
          left: eye.x - eyeW / 2,
          top: eye.y - eyeH / 2,
          width: eyeW,
          height: eyeH,
          borderRadius: eyeH / 2,
          opacity: blink,
          transform: [
            { rotate: `${EMMA_FACE_TILT_DEG}deg` },
            {
              scaleY: blink.interpolate({
                inputRange: [0, 1],
                outputRange: [0.15, 1],
              }),
            },
          ],
        },
      ]}
    />
  );

  const brow = (point: { x: number; y: number }, tilt: number) => (
    <View
      style={[
        styles.brow,
        {
          left: point.x - browW / 2,
          top: point.y + pose.browLift - 3,
          width: browW,
          transform: [{ rotate: `${EMMA_FACE_TILT_DEG + tilt}deg` }],
        },
      ]}
    />
  );

  const cheek = (point: { x: number; y: number }) => (
    <View
      style={[
        styles.cheek,
        {
          left: point.x - cheekW / 2,
          top: point.y - cheekH / 2,
          width: cheekW,
          height: cheekH,
          borderRadius: cheekH / 2,
          opacity: pose.cheekOpacity,
          transform: [{ rotate: `${EMMA_FACE_TILT_DEG}deg` }],
        },
      ]}
    />
  );

  return (
    <View style={[StyleSheet.absoluteFill, styles.root]} pointerEvents="none">
      {cheek(cheekL)}
      {cheek(cheekR)}
      {brow(browL, pose.browTiltLeft)}
      {brow(browR, pose.browTiltRight)}
      {lid(eyeL)}
      {lid(eyeR)}

      {/* Lip-sync mouth on Emma's lips */}
      <View
        style={[
          styles.mouthWrap,
          {
            left: mouth.x - mouthW / 2,
            top: mouth.y - mouthH / 2,
            width: mouthW,
            height: mouthH,
            transform: [{ rotate: `${EMMA_FACE_TILT_DEG}deg` }],
          },
        ]}
      >
        {/* Outer lips themselves open/close (not only the cavity) */}
        <Animated.View
          style={[
            styles.lipBase,
            {
              borderRadius: mouthH / 2,
              transform: [
                {
                  scaleX: mouthScaleX.interpolate({
                    inputRange: [0.4, 1.25],
                    outputRange: [0.62, 1.08],
                  }),
                },
                {
                  scaleY: mouthScaleY.interpolate({
                    inputRange: [0.05, 1.35],
                    outputRange: [0.48, 1.12],
                  }),
                },
              ],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.cavity,
            {
              borderRadius: mouthH / 2,
              transform: [{ scaleX: mouthScaleX }, { scaleY: mouthScaleY }],
            },
          ]}
        >
          <View
            style={[
              styles.teeth,
              { opacity: shape.teeth * 0.88, height: mouthH * 0.2 },
            ]}
          />
          <View
            style={[
              styles.tongue,
              { opacity: shape.tongue * 0.9, height: mouthH * 0.3 },
            ]}
          />
        </Animated.View>
        {/* Lip line for closed / smiling shapes */}
        <View
          style={[
            styles.lipLine,
            {
              top: mouthH / 2 - 1,
              opacity: viseme === 'closed' || viseme === 'smile' ? 0.85 : 0.25,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 60, elevation: 60 },
  lid: {
    position: 'absolute',
    backgroundColor: '#eec39e',
    borderBottomWidth: 2,
    borderBottomColor: 'rgba(80,45,35,0.65)',
  },
  brow: {
    position: 'absolute',
    height: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(62,36,26,0.38)',
  },
  cheek: {
    position: 'absolute',
    backgroundColor: 'rgba(244,114,150,0.62)',
  },
  mouthWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lipBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#b85a5e',
    opacity: 0.92,
  },
  cavity: {
    position: 'absolute',
    left: '7%',
    right: '7%',
    top: '8%',
    bottom: '8%',
    backgroundColor: '#471418',
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  teeth: {
    alignSelf: 'center',
    width: '62%',
    backgroundColor: '#fff8ee',
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  tongue: {
    alignSelf: 'center',
    width: '52%',
    backgroundColor: '#d97b82',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
  },
  lipLine: {
    position: 'absolute',
    left: '9%',
    right: '9%',
    height: 3,
    borderRadius: 1,
    backgroundColor: '#8e3f42',
  },
});
