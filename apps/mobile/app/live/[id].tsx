import { Redirect, useLocalSearchParams } from 'expo-router';

// v0.3.9: all live is pre-recorded 10-minute Emma video in a swipe
// feed. Old live links open the feed at that show.
export default function LiveRedirect() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const target = id && id.startsWith('demo-') ? id : 'demo-prerecorded-10min';
  return <Redirect href={{ pathname: '/swipe-live', params: { id: target } }} />;
}
