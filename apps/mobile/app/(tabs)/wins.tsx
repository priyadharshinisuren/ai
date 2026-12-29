import { StyleSheet, View } from 'react-native';
import { LogoText } from '../../src/components/Logo';
import { WinsList } from '../../src/components/WinsList';

// Wins bottom tab (screenshot nav): auction wins + Pay now.
export default function Wins() {
  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <LogoText size={25} />
      </View>
      <WinsList />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff', paddingTop: 10 },
  headerRow: { paddingHorizontal: 16, paddingBottom: 6 },
});
