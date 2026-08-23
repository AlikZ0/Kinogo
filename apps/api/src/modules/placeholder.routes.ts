import type { FastifyPluginAsync, FastifyReply } from 'fastify'
import { z } from 'zod'
import { stableUnit } from '../lib/crypto.js'

const querySchema = z.object({
  /** Title to render on the artwork. */
  t: z.string().min(1).max(80).default('StreamBox'),
  /** Secondary line (year, genre). */
  s: z.string().max(40).optional(),
})

/**
 * Generated placeholder artwork.
 *
 * The demo catalogue must not ship copyrighted posters, so posters and
 * backdrops are rendered as deterministic SVG gradients from the title. It is
 * also a genuinely useful fallback for a real catalogue with missing artwork.
 */
const placeholderRoutes: FastifyPluginAsync = async (app) => {
  app.get('/poster.svg', async (request, reply) => {
    const { t, s } = querySchema.parse(request.query)
    return send(reply, poster(t, s))
  })

  app.get('/backdrop.svg', async (request, reply) => {
    const { t, s } = querySchema.parse(request.query)
    return send(reply, backdrop(t, s))
  })

  /**
   * Demo subtitle track, so the player's caption controls are exercised
   * end-to-end without shipping third-party subtitle files.
   */
  app.get('/subtitles.vtt', async (request, reply) => {
    const { t, lang } = querySchema
      .extend({ lang: z.enum(['en', 'ru']).default('en') })
      .parse(request.query)
    return reply
      .header('content-type', 'text/vtt; charset=utf-8')
      .header('cache-control', 'public, max-age=86400')
      .send(subtitles(t, lang))
  })

  function send(reply: FastifyReply, svg: string) {
    return reply
      .header('content-type', 'image/svg+xml; charset=utf-8')
      .header('cache-control', 'public, max-age=604800, immutable')
      .send(svg)
  }
}

const CUES = {
  en: [
    'Demo caption track for {title}.',
    'StreamBox only serves content the operator owns or has licensed.',
    'Captions are configured per rendition in the admin panel.',
    'Switch tracks from the player subtitle menu.',
  ],
  ru: [
    'Демонстрационные субтитры для «{title}».',
    'StreamBox показывает только собственный или лицензированный контент.',
    'Дорожки субтитров настраиваются в админ-панели.',
    'Переключить дорожку можно в меню плеера.',
  ],
} as const

function subtitles(title: string, lang: 'en' | 'ru'): string {
  const lines = CUES[lang]
  const blocks = lines.map((line, index) => {
    const start = index * 12
    const end = start + 10
    return `${index + 1}\n${timecode(start)} --> ${timecode(end)}\n${line.replace('{title}', title)}`
  })
  return `WEBVTT\n\n${blocks.join('\n\n')}\n`
}

function timecode(seconds: number): string {
  const h = String(Math.floor(seconds / 3600)).padStart(2, '0')
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')
  const s = String(seconds % 60).padStart(2, '0')
  return `${h}:${m}:${s}.000`
}

/** XML-escapes text before it is interpolated into the SVG document. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const PALETTES = [
  ['#1a2c8f', '#5c80ff'],
  ['#3b0d4d', '#c1121f'],
  ['#0b3c49', '#22c55e'],
  ['#4a2f00', '#f9b73e'],
  ['#111827', '#3355f5'],
  ['#2b1055', '#7597de'],
  ['#132a13', '#4f772d'],
  ['#3d0814', '#e63946'],
]

function palette(seed: string): [string, string] {
  const index = Math.floor(stableUnit(seed) * PALETTES.length) % PALETTES.length
  return PALETTES[index] as [string, string]
}

/** Wraps a title onto at most three lines for the artwork. */
function wrap(text: string, perLine: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if ((current + ' ' + word).trim().length > perLine && current) {
      lines.push(current)
      current = word
    } else {
      current = (current + ' ' + word).trim()
    }
    if (lines.length === maxLines) break
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines
}

function poster(title: string, subtitle?: string): string {
  const [from, to] = palette(title)
  const lines = wrap(title, 16, 3)
  const startY = 470 - (lines.length - 1) * 22
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600" role="img" aria-label="${escapeXml(title)}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${from}"/>
      <stop offset="100%" stop-color="${to}"/>
    </linearGradient>
    <linearGradient id="f" x1="0" y1="0" x2="0" y2="1">
      <stop offset="45%" stop-color="rgba(5,7,13,0)"/>
      <stop offset="100%" stop-color="rgba(5,7,13,0.94)"/>
    </linearGradient>
  </defs>
  <rect width="400" height="600" fill="#05070d"/>
  <rect width="400" height="600" fill="url(#g)" opacity="0.85"/>
  <circle cx="320" cy="120" r="150" fill="rgba(255,255,255,0.06)"/>
  <circle cx="70" cy="330" r="110" fill="rgba(255,255,255,0.05)"/>
  <rect width="400" height="600" fill="url(#f)"/>
  <g font-family="Inter, Helvetica, Arial, sans-serif" fill="#ffffff">
    ${lines
      .map(
        (line, index) =>
          `<text x="28" y="${startY + index * 34}" font-size="28" font-weight="700">${escapeXml(line)}</text>`,
      )
      .join('\n    ')}
    ${subtitle ? `<text x="28" y="${startY + lines.length * 34 + 8}" font-size="15" fill="rgba(255,255,255,0.7)">${escapeXml(subtitle)}</text>` : ''}
  </g>
</svg>`
}

function backdrop(title: string, subtitle?: string): string {
  const [from, to] = palette(`${title}-backdrop`)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" role="img" aria-label="${escapeXml(title)}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${from}"/>
      <stop offset="100%" stop-color="${to}"/>
    </linearGradient>
    <linearGradient id="f" x1="0" y1="0" x2="0" y2="1">
      <stop offset="40%" stop-color="rgba(5,7,13,0)"/>
      <stop offset="100%" stop-color="rgba(5,7,13,0.96)"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="900" fill="#05070d"/>
  <rect width="1600" height="900" fill="url(#g)" opacity="0.8"/>
  <circle cx="1250" cy="220" r="360" fill="rgba(255,255,255,0.05)"/>
  <circle cx="300" cy="700" r="280" fill="rgba(255,255,255,0.04)"/>
  <rect width="1600" height="900" fill="url(#f)"/>
  <g font-family="Inter, Helvetica, Arial, sans-serif" fill="#ffffff">
    <text x="90" y="740" font-size="64" font-weight="800">${escapeXml(title.slice(0, 40))}</text>
    ${subtitle ? `<text x="90" y="790" font-size="24" fill="rgba(255,255,255,0.72)">${escapeXml(subtitle)}</text>` : ''}
  </g>
</svg>`
}

export default placeholderRoutes
