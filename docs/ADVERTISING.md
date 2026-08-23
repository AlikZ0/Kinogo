# Advertising

The free plan is funded by advertising. Two rules shape the whole subsystem:

1. **No business logic lives in a provider.** Consent, premium exemption and
   frequency capping are decided by `AdService`; a provider only translates to
   and from its network. Swapping networks changes configuration, not rules.
2. **Nothing is requested without consent.** When `CONSENT_REQUIRED=true` and
   the visitor has not allowed the advertising category, the server does not
   call an ad network and the browser loads no ad SDK.

## Placements

| Type | Where | Notes |
| --- | --- | --- |
| `BANNER` | Home, catalogue, title page | Between content blocks, never over the video |
| `PREROLL` | Before playback | Skippable after `SKIP_AFTER_SECONDS` |
| `MIDROLL` | Inside long titles | Only above `MIDROLL_MIN_DURATION_SECONDS`, spaced out |
| `POSTROLL` | After a title ends | Disabled by default in the seed |
| `NATIVE` | Catalogue grid | Clearly labelled "Sponsored" |

Placements are rows in `AdPlacement`: name, slug, type, provider, enabled flag
and a JSON `config`. The seed creates seven; the admin panel creates more.

## Frequency policy

Defaults live in `packages/config/src/ads.ts` and are overridable by
environment, then by each placement's `config`. The **stricter** value wins in
practice because the placement override is applied on top.

| Setting | Default | Effect |
| --- | --- | --- |
| `MAX_PREROLL_PER_SESSION` | 1 | Pre-rolls per ~12 h session window |
| `MAX_MIDROLL_PER_HOUR` | 2 | Rolling hourly cap |
| `AD_COOLDOWN_SECONDS` | 600 | Minimum gap between two video ads |
| `MIDROLL_MIN_DURATION_SECONDS` | 2700 | Titles shorter than 45 min get no mid-roll |
| `MIDROLL_SPACING_SECONDS` | 1800 | Gap between mid-roll slots |
| `SKIP_AFTER_SECONDS` | 5 | `null` = not skippable |
| `FREE_USER_ADS_ENABLED` | true | Master switch for the free plan |
| `PREMIUM_USER_ADS_ENABLED` | false | Premium is ad-free |
| `FREE_ALLOWED_TYPES` | all | Types a free account may be served |
| `PREMIUM_ALLOWED_TYPES` | none | |

Counters live in Redis, keyed by the salted session hash. Two deliberate
asymmetries:

- **Video ads fail closed.** If Redis is unavailable the counter is unknown, and
  a mid-roll is *not* served — an outage must not flood viewers with ads.
- **Banners fail open.** They are non-intrusive, so an unknown counter still
  serves.

Mid-roll breaks are never placed in the final two minutes of a title.

## Decision order

`AdService.getSlot()` short-circuits in this order, and the reason is always
returned to the client:

```
unknown_placement → disabled → premium → disabled (type not allowed)
  → no_consent → frequency_capped → provider.getAd()
  → no_fill (house-ad backfill first) → ok
```

The client therefore always knows *why* a slot is blank, which makes an
"ads aren't showing" report diagnosable instead of a guess.

## Providers

### `MockAdProvider` — house ads

First-party creatives promoting Premium and the catalogue. Used in development
and as the **no-fill backfill** in production: if a network returns nothing, the
slot shows our own promotion rather than an empty box. Because the creatives are
first-party, they are safe to serve without third-party ad consent.

### `GoogleAdsProvider`

- **Display / native**: returns a *slot descriptor* (`clientId`, `slotId`,
  `adUnitPath`, sizes). The browser renders it with the Google Publisher Tag,
  which is loaded lazily and only after advertising consent.
- **Video**: builds a Google Ad Manager VAST tag URL for the IMA SDK, with
  `vpos` set from the placement type.
- **Non-personalised mode**: when consent for personalisation is missing, the
  request carries `npa=1`.

StreamBox never posts user identifiers to Google itself — the SDK owns that
exchange — and mirrors every event into its own `AdEvent` table so first-party
reporting is complete regardless of the network.

Per-placement `config` for Google:

```json
{
  "clientId": "ca-pub-…",
  "slotId": "div-gpt-ad-home-banner",
  "adUnitPath": "/1234567/streambox/home_banner",
  "width": 970,
  "height": 90,
  "videoSize": "640x480",
  "skipAfterSeconds": 5,
  "descriptionUrl": "https://streambox.example/movie/…"
}
```

### Adding a third network

```ts
export class AdProvider2 implements AdProvider {
  readonly name = 'provider2'
  async getAd(context: AdRequestContext): Promise<AdCreative | null> { … }
  async trackImpression(event: AdTrackingEvent) { … }
  async trackClick(event: AdTrackingEvent) { … }
  async trackStart(event: AdTrackingEvent) { … }
  async trackComplete(event: AdTrackingEvent) { … }
  async trackSkip(event: AdTrackingEvent) { … }
}
```

Register it in `apps/api/src/providers/ads/index.ts`, add the key to the
`AD_PROVIDER` enum in `packages/config/src/env.ts`, then select it per placement
in the admin panel. No service or component changes.

## Event funnel

| Event | Emitted by | Meaning |
| --- | --- | --- |
| `AD_REQUEST` | server | A slot was requested |
| `AD_LOADED` | server | A creative was returned |
| `AD_IMPRESSION` | client | Banner: ≥50 % visible for 1 s. Video: playback began |
| `AD_START` | client | Video ad started |
| `AD_QUARTILE_25/50/75` | client | Progress, each reported once |
| `AD_COMPLETE` | client | Watched to the end |
| `AD_SKIP` | client | Skipped after the skip offset |
| `AD_CLICK` | client | Creative clicked |
| `AD_ERROR` | both | `media_error`, `load_timeout`, `no_creative`, provider error |

Banner impressions use an MRC-style viewability rule (50 % for one second)
rather than counting on render, so the numbers mean something.

Video ads carry an **8 second load watchdog**: a creative that never starts is
reported as `AD_ERROR: load_timeout` and the break is released. A broken ad must
never hold the feature film hostage.

## Reporting

`/admin/ad-stats?days=30` returns, per placement: requests, loaded,
impressions, starts, each quartile, completes, skips, clicks, errors, CTR,
completion rate and a revenue estimate.

The revenue figure is an **estimate** derived from a fixed placeholder eCPM
(`PLACEHOLDER_ECPM_CENTS` in `AdminService`). Replace it with figures from your
network's reporting API before treating it as real; the dashboard labels it as a
placeholder for exactly this reason.

## What the viewer sees

The public [`/advertising`](../apps/web/pages/advertising.vue) page documents
every slot, the live frequency numbers pulled from the API, what advertisers
receive and how to turn ads off. Keeping that page generated from the real policy
means it cannot drift from the implementation.

## Testing

```bash
pnpm --filter @streambox/api test   # tests/integration/ads.test.ts
```

Covered: consent gating (three states), premium exemption, per-session and
per-hour caps, session isolation, placement-level overrides, break planning for
long/short titles, the full event funnel, and that no user id is attached
without advertising consent.
