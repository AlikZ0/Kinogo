import { describe, expect, it } from 'vitest'
import { toApiFailure, toApiStatus } from '../../composables/useApi'

/**
 * These helpers decide what the viewer is told when a request fails, so their
 * edge cases matter: a wrong answer here turns a rate limit or an outage into
 * "this title does not exist".
 */
describe('toApiStatus', () => {
  it('prefers the transport status', () => {
    expect(toApiStatus({ response: { status: 429 }, statusCode: 500 })).toBe(429)
  })

  it('reads the status from a wrapped cause', () => {
    expect(toApiStatus({ statusCode: 500, cause: { response: { status: 404 } } })).toBe(404)
  })

  it('recognises our own not-found envelope', () => {
    expect(toApiStatus({ statusCode: 500, data: { error: { code: 'NOT_FOUND' } } })).toBe(404)
    expect(toApiStatus({ statusCode: 500, data: { error: { code: 'ROUTE_NOT_FOUND' } } })).toBe(404)
  })

  it('uses a meaningful NuxtError status when there is nothing better', () => {
    expect(toApiStatus({ statusCode: 403 })).toBe(403)
  })

  it('never lets a default 500 mask a real status', () => {
    // A bare NuxtError defaults to 500; that must not be reported as 404.
    expect(toApiStatus({ statusCode: 500 })).toBe(500)
  })

  it('falls back for junk input', () => {
    expect(toApiStatus(undefined)).toBe(500)
    expect(toApiStatus(new Error('boom'))).toBe(500)
    expect(toApiStatus('nonsense', 502)).toBe(502)
  })
})

describe('toApiFailure', () => {
  it('unwraps the API error envelope', () => {
    const failure = toApiFailure({
      data: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
    })
    expect(failure.code).toBe('INVALID_CREDENTIALS')
    expect(failure.message).toBe('Invalid email or password')
    expect(failure.fields).toEqual({})
  })

  it('maps validation details onto form fields', () => {
    const failure = toApiFailure({
      data: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Some fields need attention',
          details: [
            { path: 'email', message: 'Enter a valid email address' },
            { path: 'password', message: 'Password must contain a digit' },
            { path: '', message: 'ignored — no field to attach it to' },
          ],
        },
      },
    })
    expect(failure.fields).toEqual({
      email: 'Enter a valid email address',
      password: 'Password must contain a digit',
    })
  })

  it('uses the fallback message for an unrecognised failure', () => {
    const failure = toApiFailure(new Error('socket hang up'), 'Could not sign you in.')
    expect(failure.code).toBe('UNKNOWN')
    expect(failure.message).toBe('Could not sign you in.')
  })
})
