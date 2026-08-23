import type Hls from 'hls.js'
import type { ErrorData, Level, HlsConfig } from 'hls.js'
import { QUALITY_HEIGHT } from '@streambox/types'
import type { PlaybackResponse, VideoQuality } from '@streambox/types'

export interface QualityChoice {
  /** `-1` selects adaptive bitrate. */
  levelIndex: number
  label: string
  height: number
  locked: boolean
}

/**
 * Playback engine.
 *
 * Wraps HLS.js and the media element so the UI component only deals with
 * reactive state. Two delivery paths:
 *
 *  - Safari / iOS: the manifest is handed to the native player, which keeps
 *    AirPlay, Picture-in-Picture and the system fullscreen control working;
 *  - everywhere else: HLS.js with `autoLevelCapping` used to enforce the
 *    plan's maximum rendition.
 *
 * No DRM handling of any kind is involved: StreamBox plays plain HLS that the
 * operator is licensed to distribute.
 */
export function usePlayerEngine() {
  const video = ref<HTMLVideoElement | null>(null)
  let hls: Hls | null = null
  let HlsCtor: typeof Hls | null = null
  /** Bounded manifest retries — an unreachable stream must not loop forever. */
  let manifestRetries = 0
  const MAX_MANIFEST_RETRIES = 2

  const ready = ref(false)
  const playing = ref(false)
  const waiting = ref(false)
  const ended = ref(false)
  const currentTime = ref(0)
  const duration = ref(0)
  const bufferedEnd = ref(0)
  const volume = ref(1)
  const muted = ref(false)
  const error = ref<string | null>(null)

  const levels = ref<Level[]>([])
  const currentLevel = ref(-1)
  const selectedLevel = ref(-1)
  const maxAllowedHeight = ref(1080)
  const usingNativeHls = ref(false)

  const subtitleTracks = ref<Array<{ index: number; label: string; language: string }>>([])
  const activeSubtitle = ref(-1)

  const progressPercent = computed(() =>
    duration.value > 0 ? (currentTime.value / duration.value) * 100 : 0,
  )
  const bufferedPercent = computed(() =>
    duration.value > 0 ? (bufferedEnd.value / duration.value) * 100 : 0,
  )

  /** Quality menu: `Auto` plus every rendition, locked ones marked. */
  const qualityChoices = computed<QualityChoice[]>(() => {
    const choices: QualityChoice[] = [
      { levelIndex: -1, label: 'Auto', height: 0, locked: false },
    ]
    for (const [index, level] of levels.value.entries()) {
      choices.push({
        levelIndex: index,
        label: level.height ? `${level.height}p` : `${Math.round((level.bitrate ?? 0) / 1000)}kbps`,
        height: level.height ?? 0,
        locked: (level.height ?? 0) > maxAllowedHeight.value,
      })
    }
    return choices
  })

  function maxHeightFor(quality: VideoQuality): number {
    return QUALITY_HEIGHT[quality] ?? 1080
  }

  async function attach(playback: PlaybackResponse): Promise<void> {
    const element = video.value
    if (!element) return

    detach()
    error.value = null
    ended.value = false
    manifestRetries = 0
    maxAllowedHeight.value = maxHeightFor(playback.maxQuality)

    const nativeSupport = element.canPlayType('application/vnd.apple.mpegurl') !== ''
    const { default: HlsModule } = await import('hls.js')
    HlsCtor = HlsModule

    // Native HLS wins on Apple platforms; HLS.js everywhere else.
    if (nativeSupport && (isAppleDevice() || !HlsModule.isSupported())) {
      usingNativeHls.value = true
      element.src = playback.hlsUrl
    } else if (HlsModule.isSupported()) {
      usingNativeHls.value = false
      const config: Partial<HlsConfig> = {
        // Keep startup latency low on mobile networks.
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        backBufferLength: 30,
        capLevelToPlayerSize: true,
        startLevel: -1,
        enableWorker: true,
        lowLatencyMode: false,
        fragLoadingMaxRetry: 4,
        manifestLoadingMaxRetry: 3,
      }
      hls = new HlsModule(config)

      hls.on(HlsModule.Events.MANIFEST_PARSED, () => {
        levels.value = hls?.levels ?? []
        applyQualityCap()
      })
      hls.on(HlsModule.Events.LEVEL_SWITCHED, (_event, data) => {
        currentLevel.value = data.level
      })
      hls.on(HlsModule.Events.ERROR, (_event, data: ErrorData) => {
        if (!data.fatal) return
        handleFatalError(data)
      })

      hls.loadSource(playback.hlsUrl)
      hls.attachMedia(element)
    } else if (playback.fallbackUrl) {
      // Very old browser: progressive MP4 is better than nothing.
      usingNativeHls.value = true
      element.src = playback.fallbackUrl
    } else {
      error.value = 'This browser cannot play the stream.'
      return
    }

    ready.value = true
  }

  /**
   * Recovers from fatal HLS errors instead of dropping the viewer on a dead
   * player: network errors retry, media errors reset the decoder.
   *
   * Only an *authorisation* failure on the manifest is reported as `expired`,
   * which is the one case the page can fix by minting a new signed URL. Any
   * other manifest failure is retried a bounded number of times and then
   * surfaced — otherwise an unreachable origin would put the page into an
   * endless reload loop.
   */
  function handleFatalError(data: ErrorData): void {
    if (!HlsCtor || !hls) return
    switch (data.type) {
      case HlsCtor.ErrorTypes.NETWORK_ERROR: {
        const manifestFailure =
          data.details === HlsCtor.ErrorDetails.MANIFEST_LOAD_ERROR ||
          data.details === HlsCtor.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
          data.details === HlsCtor.ErrorDetails.MANIFEST_PARSING_ERROR
        if (manifestFailure) {
          const status = data.response?.code
          if (status === 401 || status === 403 || status === 410) {
            error.value = 'expired'
            return
          }
          if (manifestRetries < MAX_MANIFEST_RETRIES) {
            manifestRetries++
            hls.startLoad()
            return
          }
          error.value = 'We could not load this stream. Please try again in a moment.'
          hls.destroy()
          hls = null
          return
        }
        hls.startLoad()
        return
      }
      case HlsCtor.ErrorTypes.MEDIA_ERROR:
        hls.recoverMediaError()
        return
      default:
        error.value = 'Playback failed. Please try again.'
        hls.destroy()
        hls = null
    }
  }

  /** Enforces the plan's rendition ceiling inside the ABR algorithm. */
  function applyQualityCap(): void {
    if (!hls) return
    const allowed = levels.value
      .map((level, index) => ({ index, height: level.height ?? 0 }))
      .filter((entry) => entry.height <= maxAllowedHeight.value)
    hls.autoLevelCapping = allowed.length > 0 ? Math.max(...allowed.map((e) => e.index)) : -1
  }

  function selectQuality(levelIndex: number): void {
    const choice = qualityChoices.value.find((entry) => entry.levelIndex === levelIndex)
    if (!choice || choice.locked) return
    selectedLevel.value = levelIndex
    if (hls) hls.currentLevel = levelIndex
  }

  function readSubtitleTracks(): void {
    const element = video.value
    if (!element) return
    const tracks: Array<{ index: number; label: string; language: string }> = []
    for (let index = 0; index < element.textTracks.length; index++) {
      const track = element.textTracks[index]
      if (!track || (track.kind !== 'subtitles' && track.kind !== 'captions')) continue
      tracks.push({ index, label: track.label || track.language, language: track.language })
      // Start hidden — captions are opt-in.
      track.mode = 'disabled'
    }
    subtitleTracks.value = tracks
    activeSubtitle.value = -1
  }

  function selectSubtitle(index: number): void {
    const element = video.value
    if (!element) return
    for (let i = 0; i < element.textTracks.length; i++) {
      const track = element.textTracks[i]
      if (track) track.mode = i === index ? 'showing' : 'disabled'
    }
    activeSubtitle.value = index
  }

  /* ------------------------------------------------------------- transport */

  async function play(): Promise<void> {
    try {
      await video.value?.play()
    } catch {
      // Autoplay was blocked; the UI keeps showing the play button.
      playing.value = false
    }
  }

  function pause(): void {
    video.value?.pause()
  }

  function toggle(): void {
    if (playing.value) pause()
    else void play()
  }

  function seek(seconds: number): void {
    const element = video.value
    if (!element || !Number.isFinite(seconds)) return
    element.currentTime = Math.min(Math.max(0, seconds), duration.value || seconds)
  }

  function skip(delta: number): void {
    seek(currentTime.value + delta)
  }

  function setVolume(value: number): void {
    const element = video.value
    if (!element) return
    const clamped = Math.min(1, Math.max(0, value))
    element.volume = clamped
    element.muted = clamped === 0
    volume.value = clamped
    muted.value = element.muted
  }

  function toggleMute(): void {
    const element = video.value
    if (!element) return
    element.muted = !element.muted
    muted.value = element.muted
  }

  function detach(): void {
    hls?.destroy()
    hls = null
    levels.value = []
    currentLevel.value = -1
    selectedLevel.value = -1
    ready.value = false
  }

  /** Binds the media element events; call from the component's onMounted. */
  function bind(): void {
    const element = video.value
    if (!element) return
    const on = <K extends keyof HTMLMediaElementEventMap>(
      event: K,
      handler: (e: HTMLMediaElementEventMap[K]) => void,
    ) => element.addEventListener(event, handler as EventListener)

    on('loadedmetadata', () => {
      duration.value = Number.isFinite(element.duration) ? element.duration : 0
      readSubtitleTracks()
    })
    on('durationchange', () => {
      duration.value = Number.isFinite(element.duration) ? element.duration : duration.value
    })
    on('timeupdate', () => {
      currentTime.value = element.currentTime
      const buffered = element.buffered
      bufferedEnd.value = buffered.length ? buffered.end(buffered.length - 1) : 0
    })
    on('play', () => {
      playing.value = true
      ended.value = false
    })
    on('pause', () => {
      playing.value = false
    })
    on('waiting', () => {
      waiting.value = true
    })
    on('playing', () => {
      waiting.value = false
    })
    on('ended', () => {
      playing.value = false
      ended.value = true
    })
    on('volumechange', () => {
      volume.value = element.volume
      muted.value = element.muted
    })
    on('error', () => {
      if (!error.value) error.value = 'Playback failed. Please try again.'
    })
  }

  onBeforeUnmount(detach)

  return {
    video,
    ready,
    playing,
    waiting,
    ended,
    currentTime,
    duration,
    volume,
    muted,
    error,
    progressPercent,
    bufferedPercent,
    qualityChoices,
    currentLevel,
    selectedLevel,
    subtitleTracks,
    activeSubtitle,
    usingNativeHls,
    attach,
    detach,
    bind,
    play,
    pause,
    toggle,
    seek,
    skip,
    setVolume,
    toggleMute,
    selectQuality,
    selectSubtitle,
  }
}

function isAppleDevice(): boolean {
  if (import.meta.server) return false
  const ua = navigator.userAgent
  const iOS = /iPad|iPhone|iPod/.test(ua)
  // iPadOS reports as Macintosh but exposes touch points.
  const iPadOS = ua.includes('Macintosh') && navigator.maxTouchPoints > 1
  const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(ua)
  return iOS || iPadOS || safari
}
