import { describe, expect, it } from 'vitest'
import { DEFAULT_AD_POLICY, adPolicyFromEnv } from '@streambox/config'
import { parseDurationMs, parseDurationSeconds } from '../../src/lib/duration.js'
import { slugify, uniqueSlug } from '../../src/lib/slug.js'
import { pseudonymise, safeCompare, sha256, stableUnit } from '../../src/lib/crypto.js'
import { WatchService } from '../../src/services/WatchService.js'
import { createHash } from 'node:crypto'
import { qualityRank, selectAsset } from '../../src/providers/video/index.js'
import { signCdnUrl } from '../../src/providers/video/shared.js'
import type { VideoAsset } from '../../src/providers/video/index.js'

describe('ad frequency policy', () => {
  it('falls back to the documented defaults', () => {
    const policy = adPolicyFromEnv({})
    expect(policy.MAX_PREROLL_PER_SESSION).toBe(DEFAULT_AD_POLICY.MAX_PREROLL_PER_SESSION)
    expect(policy.PREMIUM_USER_ADS_ENABLED).toBe(false)
  })

  it('reads overrides from the environment', () => {
    const policy = adPolicyFromEnv({
      MAX_PREROLL_PER_SESSION: '3',
      MAX_MIDROLL_PER_HOUR: '0',
      AD_COOLDOWN_SECONDS: '30',
      FREE_USER_ADS_ENABLED: 'false',
      PREMIUM_USER_ADS_ENABLED: '1',
    })
    expect(policy.MAX_PREROLL_PER_SESSION).toBe(3)
    expect(policy.MAX_MIDROLL_PER_HOUR).toBe(0)
    expect(policy.AD_COOLDOWN_SECONDS).toBe(30)
    expect(policy.FREE_USER_ADS_ENABLED).toBe(false)
    expect(policy.PREMIUM_USER_ADS_ENABLED).toBe(true)
  })

  it('ignores malformed values rather than disabling capping', () => {
    const policy = adPolicyFromEnv({ MAX_PREROLL_PER_SESSION: 'not-a-number' })
    expect(policy.MAX_PREROLL_PER_SESSION).toBe(DEFAULT_AD_POLICY.MAX_PREROLL_PER_SESSION)
  })
})

describe('duration parsing', () => {
  it.each([
    ['15m', 900_000],
    ['30d', 2_592_000_000],
    ['12h', 43_200_000],
    ['45s', 45_000],
    ['500ms', 500],
    ['90', 90_000],
  ])('parses %s', (input, expected) => {
    expect(parseDurationMs(input)).toBe(expected)
  })

  it('falls back for unparseable input', () => {
    expect(parseDurationMs('soon', 1234)).toBe(1234)
    expect(parseDurationSeconds('15m')).toBe(900)
  })
})

describe('slugify', () => {
  it('produces url-safe slugs', () => {
    expect(slugify('Neon Harbour')).toBe('neon-harbour')
    expect(slugify('  Multiple   Spaces!!  ')).toBe('multiple-spaces')
    expect(slugify('Café Society')).toBe('cafe-society')
  })

  it('transliterates Cyrillic', () => {
    expect(slugify('Ночной дозор')).toBe('nochnoy-dozor')
  })

  it('appends a suffix until the slug is free', async () => {
    const taken = new Set(['film', 'film-2'])
    await expect(uniqueSlug('Film', async (candidate) => taken.has(candidate))).resolves.toBe('film-3')
  })
})

describe('crypto helpers', () => {
  it('hashes deterministically but not reversibly', () => {
    expect(sha256('token')).toBe(sha256('token'))
    expect(sha256('token')).not.toContain('token')
    expect(sha256('token')).toHaveLength(64)
  })

  it('pseudonymises with a salt and truncates', () => {
    const a = pseudonymise('203.0.113.7', 'salt-a')
    const b = pseudonymise('203.0.113.7', 'salt-b')
    expect(a).not.toBe(b)
    expect(a).toHaveLength(32)
    expect(pseudonymise(null, 'salt-a')).toBeNull()
  })

  it('compares without leaking length mismatches as errors', () => {
    expect(safeCompare('abc', 'abc')).toBe(true)
    expect(safeCompare('abc', 'abd')).toBe(false)
    expect(safeCompare('abc', 'abcd')).toBe(false)
  })

  it('derives a stable unit value from a seed', () => {
    const value = stableUnit('seed')
    expect(value).toBe(stableUnit('seed'))
    expect(value).toBeGreaterThanOrEqual(0)
    expect(value).toBeLessThanOrEqual(1)
  })
})

describe('quality entitlement', () => {
  const asset = (quality: VideoAsset['quality'], plan: VideoAsset['requiredPlan']): VideoAsset => ({
    id: `v-${quality}`,
    movieId: 'm1',
    episodeId: null,
    provider: 'mock',
    externalId: null,
    playbackUrl: null,
    hlsUrl: `https://cdn.test/${quality}.m3u8`,
    quality,
    language: 'en',
    subtitles: [],
    requiredPlan: plan,
  })

  const assets = [
    asset('Q480', 'FREE'),
    asset('Q720', 'FREE'),
    asset('Q1080', 'PREMIUM'),
  ]

  it('orders renditions by height', () => {
    expect(qualityRank('Q360')).toBeLessThan(qualityRank('Q1080'))
  })

  it('caps a free viewer at 720p even though 1080p exists', () => {
    const picked = selectAsset({
      assets,
      movieId: 'm1',
      plan: 'FREE',
      maxQuality: 'Q720',
    })
    expect(picked?.quality).toBe('Q720')
  })

  it('gives a premium viewer the 1080p rendition', () => {
    const picked = selectAsset({
      assets,
      movieId: 'm1',
      plan: 'PREMIUM',
      maxQuality: 'Q1080',
    })
    expect(picked?.quality).toBe('Q1080')
  })

  it('returns nothing when every rendition is above the plan', () => {
    const picked = selectAsset({
      assets: [asset('Q1080', 'PREMIUM')],
      movieId: 'm1',
      plan: 'FREE',
      maxQuality: 'Q720',
    })
    expect(picked).toBeNull()
  })

  it('agrees with the plan catalogue', () => {
    expect(WatchService.isQualityAllowed('Q720', 'FREE')).toBe(true)
    expect(WatchService.isQualityAllowed('Q1080', 'FREE')).toBe(false)
    expect(WatchService.isQualityAllowed('Q1080', 'PREMIUM')).toBe(true)
  })
})

describe('signed CDN URLs', () => {
  const config = {
    cdnBaseUrl: 'https://cdn.example/vod',
    signingKey: 'super-secret-signing-key',
    urlTtlSeconds: 3600,
    apiBaseUrl: '',
    apiKey: '',
  }

  it('produces the exact digest nginx secure_link will verify', () => {
    const { url, expiresAt } = signCdnUrl('/film/master.m3u8', config, { clientHash: 'abc123' })
    const parsed = new URL(url)
    const expires = parsed.searchParams.get('expires')!

    // Recompute independently, the way nginx does.
    const expected = createHash('md5')
      .update(`${expires}/vod/film/master.m3u8abc123${config.signingKey}`)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

    expect(parsed.searchParams.get('md5')).toBe(expected)
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now())
  })

  it('changes the digest when the viewer or the path changes', () => {
    const a = new URL(signCdnUrl('/a/master.m3u8', config, { clientHash: 'viewer-1' }).url)
    const b = new URL(signCdnUrl('/a/master.m3u8', config, { clientHash: 'viewer-2' }).url)
    const c = new URL(signCdnUrl('/b/master.m3u8', config, { clientHash: 'viewer-1' }).url)
    expect(a.searchParams.get('md5')).not.toBe(b.searchParams.get('md5'))
    expect(a.searchParams.get('md5')).not.toBe(c.searchParams.get('md5'))
  })

  it('omits the viewer binding for anonymous requests', () => {
    const url = new URL(signCdnUrl('/a/master.m3u8', config).url)
    expect(url.searchParams.has('cid')).toBe(false)
  })
})
