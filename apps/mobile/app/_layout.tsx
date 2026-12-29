import { Stack, router } from 'expo-router';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useAuth } from '../src/lib/auth';
import { handlePaymentResultUrl } from '../src/lib/payments';
import { useSettings } from '../src/lib/settings';
import { colors } from '../src/theme';

// ShopOn is a mobile app. On a wide desktop browser, stretching the
// phone UI full-width looks broken (banner cropped, cards huge), so on
// web we center the app in a phone-width column with a soft backdrop.
// Narrow web (phone browser) and native iOS/Android are full-width.
const PHONE_MAX_WIDTH = 460;
const WIDE_BREAKPOINT = 560;

export default function RootLayout() {
  // Load persisted API endpoint/demo account, then restore the JWT
  // session from secure storage (real mode; mock mode is a no-op).
  const loadSettings = useSettings((s) => s.load);
  const restoreAuth = useAuth((s) => s.restore);
  useEffect(() => {
    loadSettings().then(() => restoreAuth());
  }, [loadSettings, restoreAuth]);

  // Razorpay hosted-checkout return: shopon://payment-result?... (native).
  // Verify the signature server-side, then land on Orders.
  useEffect(() => {
    const handle = (url: string | null) => {
      if (!url || !url.includes('payment-result')) return;
      handlePaymentResultUrl(url)
        .catch(() => null)
        .finally(() => router.replace('/orders'));
    };
    void Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, []);

  const { width } = useWindowDimensions();
  const phoneFrame = Platform.OS === 'web' && width > WIDE_BREAKPOINT;

  const app = (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="sign-in" options={{ title: 'Sign In' }} />
      <Stack.Screen name="live/[id]" options={{ title: 'Live room' }} />
      <Stack.Screen name="swipe-live" options={{ headerShown: false }} />
      <Stack.Screen name="prerecorded/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="product/[id]" options={{ title: 'Product' }} />
      <Stack.Screen name="avatar/[productId]" options={{ title: 'AI Avatar Presenter' }} />
      <Stack.Screen name="seller/products" options={{ title: 'My Products' }} />
      <Stack.Screen name="seller/product-edit" options={{ title: 'Product' }} />
      <Stack.Screen name="seller/offers" options={{ title: 'Offers' }} />
      <Stack.Screen name="chat/index" options={{ title: 'Messages' }} />
      <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
      <Stack.Screen name="admin/index" options={{ title: 'Admin Dashboard' }} />
      <Stack.Screen name="orders" options={{ title: 'Orders' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
    </Stack>
  );

  return (
    <>
      <StatusBar style="dark" />
      {phoneFrame ? (
        <View style={styles.backdrop}>
          <View style={styles.phoneColumn}>{app}</View>
        </View>
      ) : (
        app
      )}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#fdeef4', // pale ShopOn pink around the phone column
  },
  phoneColumn: {
    flex: 1,
    width: '100%',
    maxWidth: PHONE_MAX_WIDTH,
    backgroundColor: colors.background,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    // Soft shadow so the column reads as a phone on desktop (web).
    shadowColor: '#14101c',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
  },
});
