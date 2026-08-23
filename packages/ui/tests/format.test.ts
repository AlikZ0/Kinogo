import { describe, expect, it } from 'vitest'
import {
  ageRatingLabel,
  formatCompactNumber,
  formatDate,
  formatDuration,
  formatMoney,
  formatTimecode,
  percentOf,
} from '../src/format.js'

describe('formatDuration', () => {
  it.each([
    [95, '1h 35m'],
    [60, '1h'],
    [45, '45m'],
    [0, '—'],
    [null, '—'],
  ])('formats %s minutes', (input, expected) => {
    expect(formatDuration(input as number | null)).toBe(expected)
  })

  it('accepts seconds when told to', () => {
    expect(formatDuration(5700, 's')).toBe('1h 35m')
  })
})

describe('formatTimecode', () => {
  it.each([
    [0, '0:00'],
    [65, '1:05'],
    [3661, '1:01:01'],
    [-5, '0:00'],
    [Number.NaN, '0:00'],
  ])('formats %s seconds', (input, expected) => {
    expect(formatTimecode(input)).toBe(expected)
  })
})

describe('formatCompactNumber', () => {
  it.each([
    [999, '999'],
    [1000, '1.0K'],
    [15_400, '15K'],
    [2_500_000, '2.5M'],
    [null, '0'],
  ])('formats %s', (input, expected) => {
    expect(formatCompactNumber(input as number | null)).toBe(expected)
  })
})

describe('formatMoney', () => {
  it('renders cents as currency', () => {
    expect(formatMoney(799)).toBe('$7.99')
    expect(formatMoney(0)).toBe('$0.00')
  })
})

describe('formatDate', () => {
  it('renders a readable date and handles junk', () => {
    expect(formatDate('2026-08-23T00:00:00.000Z')).toContain('2026')
    expect(formatDate('nonsense')).toBe('—')
    expect(formatDate(null)).toBe('—')
  })
})

describe('ageRatingLabel', () => {
  it('maps enum values to display labels', () => {
    expect(ageRatingLabel('PG13')).toBe('PG-13')
    expect(ageRatingLabel('NC17')).toBe('NC-17')
    expect(ageRatingLabel(null)).toBe('NR')
  })
})

describe('percentOf', () => {
  it('computes watched percentage from a runtime in minutes', () => {
    expect(percentOf(3000, 100)).toBe(50)
    expect(percentOf(9999, 100)).toBe(100)
    expect(percentOf(60, null)).toBe(0)
  })
})
