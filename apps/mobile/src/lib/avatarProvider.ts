// Avatar rendering provider integration point.
//
// Providers, most human first:
// - nuance: Nuance Labs (Nuance Live / Nuplex) exactly-human avatar.
//   Server mints a session token (POST /avatar/nuance/session-token)
//   with NUANCE_LABS_API_KEY on the API only; the app then joins the
//   LiveKit room. Preview limits: English only, one API persona
//   (Mira), AI label may show, ~$0.10/min. See README.
// - heygen / did / tavus: photoreal talking-head renders, own key.
// - portrait: built-in realistic human portrait presenter (Aria /
//   Kabir / Meera / Sana) with lip-sync + TTS. Always available,
//   zero keys — this is the honest fallback, never fake video.
//
// Pre-recorded 10-minute explaining videos (seller MP4 upload /
// provider render) play via PrerecordedAvatarPlayer regardless of
// provider; see src/lib/prerecorded.ts.

export type AvatarProviderKind =
  | 'portrait'
  | 'animated'
  | 'nuance'
  | 'heygen'
  | 'did'
  | 'tavus';

export interface AvatarProvider {
  kind: AvatarProviderKind;
  /** True when this provider can render right now without extra keys. */
  available: boolean;
  label: string;
}

export const PORTRAIT_AVATAR_PROVIDER: AvatarProvider = {
  kind: 'portrait',
  available: true,
  label: 'Realistic human portrait presenter (built in, no key needed)',
};

/** Back-compat alias (older imports). */
export const ANIMATED_AVATAR_PROVIDER = PORTRAIT_AVATAR_PROVIDER;

export const PHOTOREAL_AVATAR_PROVIDERS: AvatarProvider[] = [
  {
    kind: 'nuance',
    available: false,
    label:
      'Nuance Labs human avatar (needs AVATAR_PROVIDER=nuance + NUANCE_LABS_API_KEY on the API)',
  },
  { kind: 'heygen', available: false, label: 'HeyGen (needs HEYGEN_API_KEY on the API)' },
  { kind: 'did', available: false, label: 'D-ID (needs DID_API_KEY on the API)' },
  { kind: 'tavus', available: false, label: 'Tavus (needs TAVUS_API_KEY on the API)' },
];

/** The provider the app renders today without server config. */
export function activeAvatarProvider(): AvatarProvider {
  return PORTRAIT_AVATAR_PROVIDER;
}
