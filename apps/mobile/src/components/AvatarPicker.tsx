import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AVATARS } from '../lib/avatars';
import { colors, radius } from '../theme';
import type { AvatarPersona } from '../types';
import AnimatedAvatar from './AnimatedAvatar';

// Horizontal presenter picker: mini avatar face, name + personality,
// selected ring in the persona's color. Used on the avatar screen
// ("Choose your presenter"), seller product form and Sell dashboard
// ("Default presenter").

export default function AvatarPicker({
  avatars = AVATARS,
  selectedId,
  onSelect,
  disabled = false,
}: {
  avatars?: AvatarPersona[];
  selectedId: string;
  onSelect: (avatarId: string) => void;
  disabled?: boolean;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {avatars.map((persona) => {
        const selected = persona.id === selectedId;
        return (
          <Pressable
            key={persona.id}
            disabled={disabled}
            onPress={() => onSelect(persona.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            accessibilityLabel={`${persona.name}, ${persona.personality}`}
            style={[
              styles.card,
              selected && {
                borderColor: persona.colors.primary,
                borderWidth: 2.5,
                backgroundColor: `${persona.colors.secondary}26`,
              },
              disabled && styles.cardDisabled,
            ]}
          >
            {selected ? (
              <View
                style={[
                  styles.check,
                  { backgroundColor: persona.colors.primary },
                ]}
              >
                <Ionicons name="checkmark" size={13} color="#fff" />
              </View>
            ) : null}
            <AnimatedAvatar
              persona={persona}
              size={78}
              speaking={selected}
              animated={selected}
              halo={false}
            />
            <Text style={styles.name}>
              {persona.accessory} {persona.name}
            </Text>
            <Text style={styles.personality} numberOfLines={2}>
              {persona.specialty ?? persona.personality}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, paddingVertical: 4, paddingHorizontal: 2 },
  card: {
    width: 124,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  cardDisabled: { opacity: 0.55 },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  name: { color: colors.text, fontWeight: '800', fontSize: 14, marginTop: 8 },
  personality: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 2,
    lineHeight: 14,
  },
});
