import { usePathname, useRouter } from 'expo-router';
import { useMemo, useRef, type ReactNode } from 'react';
import { PanResponder, View } from 'react-native';

// v0.3.9: swipe left/right between main tabs.
// Order: Home -> Shop (Explore) -> Sell -> Wins -> Profile (Account).
// Swipe left = next tab, swipe right = previous tab. Bottom buttons
// still work. Direction-locked: only clearly horizontal drags claim
// the gesture, and child scroll views (vertical lists, horizontal
// category/filter rows) get first chance via the responder bubble
// phase, so in-page scrolling is preserved.
const TAB_ROUTES = ['/', '/explore', '/sell', '/wins', '/account'] as const;

function tabIndexForPath(pathname: string): number {
  if (pathname === '/' || pathname === '/index') return 0;
  const idx = TAB_ROUTES.findIndex(
    (route, i) => i > 0 && (pathname === route || pathname.startsWith(`${route}/`)),
  );
  return idx;
}

export default function SwipeTabNavigator({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Bubble phase only: children (scroll views, pressables) win
        // first; we claim only unclaimed, clearly horizontal drags.
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dx) > 28 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
        onPanResponderRelease: (_evt, gesture) => {
          if (Math.abs(gesture.dx) < 64) return;
          const current = tabIndexForPath(pathnameRef.current);
          if (current < 0) return;
          const next = gesture.dx < 0 ? current + 1 : current - 1;
          if (next < 0 || next >= TAB_ROUTES.length) return;
          router.navigate(TAB_ROUTES[next] as never);
        },
      }),
    [router],
  );

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      {children}
    </View>
  );
}
