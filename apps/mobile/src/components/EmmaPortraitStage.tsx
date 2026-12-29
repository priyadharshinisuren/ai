import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import type { AvatarExpression } from '../lib/avatarLive';
import { EMMA_IMAGE_ASPECT } from '../lib/emmaFace';
import EmmaFaceOverlay from './EmmaFaceOverlay';

// v0.3.6 geometry fix.
//
// Root cause of the floating mouth on VS Code web: the portrait was
// rendered with StyleSheet.absoluteFill + resizeMode="cover" and no
// explicit width/height. On React Native Web that lets the <img> /
// background layer fall back toward its intrinsic 800x1000 size, so
// Emma rendered zoomed and shifted right (face cropped to the right
// half) while EmmaFaceOverlay mapped landmarks through the centred
// cover rect of the measured stage. The mouth therefore floated in
// mid-air left of her face.
//
// Fix: portrait and overlay now share ONE explicit measured stage.
// The stage is centred in the container, capped at the portrait's
// 4:5 aspect so her full face stays visible on wide desktop web,
// and the Image gets explicit pixel width/height equal to the stage
// (never absoluteFill), so the rendered image rect is exactly the
// rect the overlay math uses, on web and native alike.

export interface EmmaStageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Centred stage rect for Emma's 4:5 portrait inside a container.
 * Fills the container height; width is capped at height * 0.8 so a
 * wide desktop window shows her full face centred instead of a
 * zoomed crop. On phone widths the stage is the full container and
 * the cover-crop inside it is the mild side crop the overlay math
 * already accounts for.
 */
export function emmaStageRect(
  containerWidth: number,
  containerHeight: number,
): EmmaStageRect {
  if (containerWidth <= 0 || containerHeight <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const width = Math.min(containerWidth, containerHeight * EMMA_IMAGE_ASPECT);
  const height = containerHeight;
  return {
    left: (containerWidth - width) / 2,
    top: 0,
    width,
    height,
  };
}

export interface EmmaPortraitStageProps {
  containerWidth: number;
  containerHeight: number;
  portrait: ImageSourcePropType;
  speaking: boolean;
  mouthLevel: number;
  mouthWidth: number;
  currentWord?: string;
  expression: AvatarExpression;
  /** Render the animated face overlay (Emma preview only). */
  showFace?: boolean;
}

export default function EmmaPortraitStage({
  containerWidth,
  containerHeight,
  portrait,
  speaking,
  mouthLevel,
  mouthWidth,
  currentWord = '',
  expression,
  showFace = true,
}: EmmaPortraitStageProps) {
  const stage = emmaStageRect(containerWidth, containerHeight);
  if (stage.width <= 0 || stage.height <= 0) return null;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.stage,
        {
          left: stage.left,
          top: stage.top,
          width: stage.width,
          height: stage.height,
        },
      ]}
    >
      <Image
        source={portrait}
        resizeMode="cover"
        style={{ width: stage.width, height: stage.height }}
        accessibilityLabel="Emma portrait"
      />
      {showFace ? (
        <EmmaFaceOverlay
          width={stage.width}
          height={stage.height}
          speaking={speaking}
          mouthLevel={mouthLevel}
          mouthWidth={mouthWidth}
          currentWord={currentWord}
          expression={expression}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    position: 'absolute',
    overflow: 'hidden',
  },
});
