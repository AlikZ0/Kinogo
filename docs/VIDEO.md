# Video

## Principles

- **Node never proxies media.** The API resolves entitlement and mints a signed
  URL; bytes flow from a CDN or the Nginx video origin directly to the player.
- **Entitlement is server-side.** The plan ceiling is applied when choosing the
  rendition *and* enforced inside the player's ABR algorithm.
- **No DRM.** StreamBox implements no DRM system and no DRM circumvention. The
  `drm` field in every playback response is `null` and stays that way. If you
  need studio-grade protection, integrate a licensed DRM service behind a new
  `VideoProvider`.

## Pipeline

```
Client                API                     Provider              Delivery
  │  GET /watch/:id    │                          │                    │
  │───────────────────►│ resolve title            │                    │
  │                    │ pick renditions          │                    │
  │                    │ plan ≤ maxQuality        │                    │
  │                    │─── getPlaybackUrl() ────►│                    │
  │                    │◄── signed URL + expiry ──│                    │
  │◄── playback DTO ───│                          │                    │
  │                                                                    │
  │────────────── GET manifest + segments (signed) ───────────────────►│
```

Ad breaks are attached by `AdService` on the same response, so the player cannot
opt out of them.

## Rendition ladder

| Quality | Height | Suggested video bitrate | Plan |
| --- | --- | --- | --- |
| `Q360` | 360p | ~0.8 Mbps | Free |
| `Q480` | 480p | ~1.4 Mbps | Free |
| `Q720` | 720p | ~2.8 Mbps | Free |
| `Q1080` | 1080p | ~5.0 Mbps | **Premium** |

The plan ceiling comes from the plan catalogue (`packages/config/src/plans.ts`),
so changing what Premium unlocks is one edit.

Reference `ffmpeg` command to package a single title as HLS with this ladder:

```bash
ffmpeg -i source.mov \
  -filter_complex "[0:v]split=4[v1][v2][v3][v4]; \
    [v1]scale=w=640:h=360[v1out];  [v2]scale=w=854:h=480[v2out]; \
    [v3]scale=w=1280:h=720[v3out]; [v4]scale=w=1920:h=1080[v4out]" \
  -map "[v1out]" -c:v:0 libx264 -b:v:0 800k  -maxrate:v:0 856k  -bufsize:v:0 1200k \
  -map "[v2out]" -c:v:1 libx264 -b:v:1 1400k -maxrate:v:1 1498k -bufsize:v:1 2100k \
  -map "[v3out]" -c:v:2 libx264 -b:v:2 2800k -maxrate:v:2 2996k -bufsize:v:2 4200k \
  -map "[v4out]" -c:v:3 libx264 -b:v:3 5000k -maxrate:v:3 5350k -bufsize:v:3 7500k \
  -map a:0 -map a:0 -map a:0 -map a:0 -c:a aac -b:a 128k -ac 2 \
  -x264-params "keyint=60:min-keyint=60:scenecut=0" \
  -f hls -hls_time 6 -hls_playlist_type vod -hls_flags independent_segments \
  -master_pl_name master.m3u8 \
  -var_stream_map "v:0,a:0 v:1,a:1 v:2,a:2 v:3,a:3" \
  "out/%v/stream.m3u8"
```

Aligned key frames (`keyint=60` at 6 s segments) are what make renditions
switchable without a visible stutter.

## Providers

### `MockVideoProvider` (`VIDEO_PROVIDER=mock`)

For development and self-hosted origins.

- An absolute `hlsUrl` is returned as-is — useful for external test streams.
- A relative path is turned into a short-lived signed URL against
  `VIDEO_CDN_BASE_URL`.

### `CloudVideoProvider` (`VIDEO_PROVIDER=cloud`)

For a hosted platform (Mux, Cloudflare Stream, Bunny, an in-house packager).
Expected contract:

```http
POST {VIDEO_API_BASE_URL}/playback
Authorization: Bearer {VIDEO_API_KEY}
{ "assetId": "…", "quality": "Q720", "ttlSeconds": 3600, "viewerHash": "…" }

200 { "hlsUrl": "https://…", "fallbackUrl": null, "expiresAt": "…" }
```

Optionally `POST /subtitles` returning `{ subtitles: [...] }`; locally
configured tracks always win, since those are what the operator uploaded.

With no API base configured it degrades to signing the CDN directly — the right
behaviour for a plain origin + edge setup. The API key never leaves the server
in any path.

### Adding a provider

```ts
export class MyVideoProvider implements VideoProvider {
  readonly name = 'myprovider'
  async getPlaybackUrl(request: PlaybackRequest): Promise<PlaybackTicket> { … }
  async getSubtitles(request: PlaybackRequest): Promise<SubtitleTrack[]> { … }
  async getAvailableQualities(request: PlaybackRequest): Promise<QualityOption[]> { … }
}
```

Register it in `apps/api/src/providers/video/index.ts` and add the key to the
`VIDEO_PROVIDER` enum. `WatchService` is untouched.

## Signed URLs

`signCdnUrl()` produces exactly what nginx's `secure_link` module verifies:

```
{CDN}/{path}?expires={unix}&md5={base64url(md5(expires + path + cid + secret))}
```

The secret is **last** in the digest string (nginx's documented recipe), and the
optional `cid` binds the link to one pseudonymous viewer. The matching edge
configuration:

```nginx
location /vod/ {
    secure_link $arg_md5,$arg_expires;
    secure_link_md5 "$arg_expires$uri$arg_cid__VIDEO_SIGNING_KEY__";
    if ($secure_link = "")  { return 403; }   # tampered
    if ($secure_link = "0") { return 410; }   # expired
    alias /srv/vod/;
}
```

`__VIDEO_SIGNING_KEY__` is templated in at deploy time — nginx cannot read a
secret from the environment. See [DEPLOYMENT.md](DEPLOYMENT.md).

Using a CDN with its own scheme (CloudFront signed URLs, Cloudflare token auth)?
Implement that scheme inside a `VideoProvider` instead; nothing else changes.

Because the URL expires, the player treats a `401`/`403`/`410` on the manifest
as "re-ticket": it asks the page for a fresh URL. That retry is **bounded** (two
manifest retries in the engine, two page reloads) so an unreachable origin
surfaces an error instead of looping.

## Player

`apps/web/composables/usePlayerEngine.ts` + `components/player/VideoPlayer.vue`.

- **Delivery**: native HLS on Apple platforms (keeps AirPlay, PiP and the system
  fullscreen control); HLS.js elsewhere.
- **Quality**: `hls.autoLevelCapping` is set to the highest rendition the plan
  allows, so ABR itself cannot exceed the entitlement. Locked entries appear in
  the menu with a padlock and open the upgrade prompt.
- **Subtitles**: `<track>` elements from the playback DTO, toggled through
  `textTracks`; off by default.
- **Resume**: `startPositionSeconds`, rewound 5 s so the cut feels natural;
  progress is reported every 15 s and on pause, unload and tab hide.
- **Controls**: play/pause, seek (drag on desktop, double-tap thirds on touch),
  volume (pointer devices only — phones own that with hardware keys),
  fullscreen with landscape orientation lock, subtitles, quality, next episode.
- **Keyboard**: `space`/`k` play-pause, `←/→` ±5 s, `j/l` ±10 s, `↑/↓` volume,
  `m` mute, `f` fullscreen, `c` captions.
- **Recovery**: network errors retry, media errors reset the decoder, expiry
  re-tickets — each bounded.

## Content and licensing

Store only assets you own or are licensed to distribute. Every title carries a
`licenseNote`, which the public page renders under "Licence and attribution" —
use it for the licence, the rights holder and any attribution the licence
requires.

The demo catalogue is entirely **fictional placeholder metadata**. Its playable
assets are well-known openly licensed sample streams (Blender Foundation open
movies, distributed as public test streams, plus Apple's HLS reference stream),
each attributed in its `licenseNote`. Replace them before running in production.

There is deliberately no scraping, no third-party stream extraction and no DRM
circumvention anywhere in this codebase, and none should be added.
