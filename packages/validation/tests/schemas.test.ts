import { describe, expect, it } from 'vitest'
import {
  adEventSchema,
  analyticsEventSchema,
  catalogQuerySchema,
  checkoutSchema,
  consentSchema,
  emailSchema,
  loginSchema,
  movieCreateSchema,
  passwordSchema,
  progressSchema,
  registerSchema,
  safeText,
  searchQuerySchema,
  slugSchema,
  stripControlChars,
  videoUpsertSchema,
} from '../src/index.js'

describe('password policy', () => {
  it('accepts a strong password', () => {
    expect(passwordSchema.safeParse('Str0ngPassword!').success).toBe(true)
  })

  it.each([
    ['too short', 'Sh0rt!'],
    ['no uppercase', 'nouppercase1'],
    ['no lowercase', 'NOLOWERCASE1'],
    ['no digit', 'NoDigitsHere'],
  ])('rejects a password with %s', (_label, value) => {
    expect(passwordSchema.safeParse(value).success).toBe(false)
  })

  it('rejects an absurdly long password rather than hashing it', () => {
    expect(passwordSchema.safeParse(`Aa1${'x'.repeat(200)}`).success).toBe(false)
  })
})

describe('email normalisation', () => {
  it('lowercases and trims', () => {
    expect(emailSchema.parse('  User@Example.COM ')).toBe('user@example.com')
  })

  it('rejects a malformed address', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false)
  })
})

describe('registration', () => {
  it('requires the terms to be accepted', () => {
    const result = registerSchema.safeParse({
      email: 'a@b.co',
      password: 'Str0ngPassword!',
      acceptTerms: false,
    })
    expect(result.success).toBe(false)
  })

  it('accepts a complete payload', () => {
    const result = registerSchema.safeParse({
      email: 'a@b.co',
      password: 'Str0ngPassword!',
      displayName: 'Ann',
      acceptTerms: true,
    })
    expect(result.success).toBe(true)
  })

  it('keeps login lenient about the password shape', () => {
    // Login must not reveal the policy by rejecting old passwords.
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true)
  })
})

describe('free text sanitising', () => {
  it('removes control characters', () => {
    expect(stripControlChars(`a${String.fromCharCode(0)}b${String.fromCharCode(31)}c`)).toBe('abc')
  })

  it('keeps unicode letters and emoji', () => {
    expect(stripControlChars('Привет 🎬')).toBe('Привет 🎬')
  })

  it('trims and enforces a maximum length', () => {
    expect(safeText(10).parse('  hello  ')).toBe('hello')
    expect(safeText(3).safeParse('toolong').success).toBe(false)
  })
})

describe('catalogue query', () => {
  it('applies defaults', () => {
    const parsed = catalogQuerySchema.parse({})
    expect(parsed.page).toBe(1)
    expect(parsed.sort).toBe('popular')
    expect(parsed.genre).toEqual([])
  })

  it('splits a comma separated genre list', () => {
    expect(catalogQuerySchema.parse({ genre: 'drama, sci-fi' }).genre).toEqual(['drama', 'sci-fi'])
  })

  it('rejects an invalid genre slug', () => {
    expect(catalogQuerySchema.safeParse({ genre: 'Drama!' }).success).toBe(false)
  })

  it('caps the page size', () => {
    expect(catalogQuerySchema.safeParse({ perPage: 1000 }).success).toBe(false)
  })

  it('rejects an impossible year', () => {
    expect(catalogQuerySchema.safeParse({ yearFrom: 1700 }).success).toBe(false)
  })

  it('rejects an unknown sort', () => {
    expect(catalogQuerySchema.safeParse({ sort: 'random' }).success).toBe(false)
  })
})

describe('search query', () => {
  it('requires a minimum length', () => {
    expect(searchQuerySchema.safeParse({ q: 'a' }).success).toBe(false)
    expect(searchQuerySchema.safeParse({ q: 'ab' }).success).toBe(true)
  })
})

describe('slug', () => {
  it.each(['neon-harbour', 'a', 'a1-b2'])('accepts %s', (value) => {
    expect(slugSchema.safeParse(value).success).toBe(true)
  })

  it.each(['Neon Harbour', 'trailing-', '-leading', 'double--dash'])('rejects %s', (value) => {
    expect(slugSchema.safeParse(value).success).toBe(false)
  })
})

describe('watch progress', () => {
  it('coerces strings and bounds the position', () => {
    expect(progressSchema.parse({ progressSeconds: '120' }).progressSeconds).toBe(120)
    expect(progressSchema.safeParse({ progressSeconds: 90_000 }).success).toBe(false)
    expect(progressSchema.safeParse({ progressSeconds: -1 }).success).toBe(false)
  })
})

describe('ad events', () => {
  it('accepts every documented event type', () => {
    for (const eventType of [
      'AD_REQUEST',
      'AD_LOADED',
      'AD_IMPRESSION',
      'AD_START',
      'AD_QUARTILE_25',
      'AD_QUARTILE_50',
      'AD_QUARTILE_75',
      'AD_COMPLETE',
      'AD_SKIP',
      'AD_CLICK',
      'AD_ERROR',
    ]) {
      const result = adEventSchema.safeParse({ adId: 'a', placementId: 'p', eventType })
      expect(result.success, eventType).toBe(true)
    }
  })

  it('rejects an invented event type', () => {
    expect(
      adEventSchema.safeParse({ adId: 'a', placementId: 'p', eventType: 'AD_MIND_READ' }).success,
    ).toBe(false)
  })
})

describe('analytics events', () => {
  it('allows only primitive property values', () => {
    expect(
      analyticsEventSchema.safeParse({ type: 'search', props: { query: 'x', results: 3, ok: true } })
        .success,
    ).toBe(true)
    expect(
      analyticsEventSchema.safeParse({ type: 'search', props: { nested: { a: 1 } } }).success,
    ).toBe(false)
  })

  it('rejects an unknown event type', () => {
    expect(analyticsEventSchema.safeParse({ type: 'whatever' }).success).toBe(false)
  })
})

describe('consent', () => {
  it('requires both category decisions', () => {
    expect(consentSchema.safeParse({ analytics: true }).success).toBe(false)
    expect(consentSchema.parse({ analytics: true, advertising: false }).version).toBe(1)
  })
})

describe('checkout', () => {
  it('defaults to a monthly premium plan', () => {
    const parsed = checkoutSchema.parse({})
    expect(parsed).toMatchObject({ plan: 'PREMIUM', interval: 'month' })
  })

  it('rejects an unknown interval', () => {
    expect(checkoutSchema.safeParse({ interval: 'decade' }).success).toBe(false)
  })
})

describe('admin movie payload', () => {
  it('requires a non-blank title', () => {
    expect(movieCreateSchema.safeParse({ title: '   ' }).success).toBe(false)
  })

  it('defaults to a draft film with no genres', () => {
    const parsed = movieCreateSchema.parse({ title: 'A Film' })
    expect(parsed.status).toBe('DRAFT')
    expect(parsed.type).toBe('MOVIE')
    expect(parsed.genreIds).toEqual([])
  })

  it('rejects a non-URL poster', () => {
    expect(movieCreateSchema.safeParse({ title: 'A', posterUrl: 'not-a-url' }).success).toBe(false)
  })

  it('bounds the rating', () => {
    expect(movieCreateSchema.safeParse({ title: 'A', rating: 11 }).success).toBe(false)
  })
})

describe('video payload', () => {
  it('defaults to an active free 1080p rendition', () => {
    const parsed = videoUpsertSchema.parse({})
    expect(parsed).toMatchObject({
      provider: 'mock',
      quality: 'Q1080',
      language: 'en',
      isActive: true,
      requiredPlan: 'FREE',
    })
    expect(parsed.subtitles).toEqual([])
  })

  it('validates subtitle tracks', () => {
    expect(
      videoUpsertSchema.safeParse({
        subtitles: [{ language: 'en', label: 'English', url: 'https://cdn/x.vtt' }],
      }).success,
    ).toBe(true)
    expect(
      videoUpsertSchema.safeParse({ subtitles: [{ language: 'en', label: 'English', url: 'x' }] })
        .success,
    ).toBe(false)
  })
})
