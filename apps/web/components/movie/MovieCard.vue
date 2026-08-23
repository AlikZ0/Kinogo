<script setup lang="ts">
import { SbBadge, SbRating, ageRatingLabel, formatDuration } from '@streambox/ui'
import type { MovieSummary } from '@streambox/types'

const props = withDefaults(
  defineProps<{
    movie: MovieSummary
    /** Fixed width for horizontal rails; grids stretch instead. */
    width?: 'rail' | 'grid'
    /** Show the resume bar when the viewer has progress. */
    showProgress?: boolean
  }>(),
  { width: 'grid', showProgress: true },
)

const { posterSrcset } = useImage()
const hovering = ref(false)

const progressPercent = computed(() =>
  props.showProgress && props.movie.progress ? props.movie.progress.percent : 0,
)
const meta = computed(() =>
  [props.movie.year, formatDuration(props.movie.duration)].filter(Boolean).join(' · '),
)
</script>

<template>
  <NuxtLink
    :to="`/movie/${movie.slug}`"
    class="group relative block shrink-0 snap-start no-tap-highlight"
    :class="width === 'rail' ? 'w-[144px] sm:w-[168px] lg:w-[196px]' : 'w-full'"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
  >
    <div
      class="relative overflow-hidden rounded-xl bg-ink-800 ring-1 ring-white/5 transition duration-300 ease-out-expo group-hover:ring-brand-400/60 group-hover:shadow-glow md:group-hover:-translate-y-1"
    >
      <div class="aspect-[2/3] w-full">
        <img
          v-if="movie.posterUrl"
          :src="movie.posterUrl"
          :srcset="posterSrcset(movie.posterUrl, 200)"
          sizes="(max-width: 640px) 40vw, 200px"
          :alt="`${movie.title} poster`"
          class="h-full w-full object-cover"
          loading="lazy"
          decoding="async"
          width="200"
          height="300"
        />
        <div v-else class="grid h-full w-full place-items-center p-3 text-center text-sm text-slate-500">
          {{ movie.title }}
        </div>
      </div>

      <!-- Desktop hover preview: metadata slides over the poster. -->
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 hidden bg-card-fade p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100 md:block"
      >
        <p class="line-clamp-2 text-sm font-semibold leading-snug text-white">{{ movie.title }}</p>
        <p class="mt-1 text-[11px] text-slate-300">{{ meta }}</p>
        <div class="mt-1.5 flex items-center gap-2">
          <SbRating :value="movie.rating" compact />
          <SbBadge v-if="movie.ageRating" outline>{{ ageRatingLabel(movie.ageRating) }}</SbBadge>
        </div>
      </div>

      <SbBadge v-if="movie.type === 'SERIES'" tone="brand" class="absolute left-2 top-2">
        Series
      </SbBadge>

      <div v-if="progressPercent > 0" class="absolute inset-x-0 bottom-0 h-1 bg-black/60">
        <div class="h-full bg-brand-400" :style="{ width: `${progressPercent}%` }" />
      </div>
    </div>

    <!-- Mobile: metadata always visible below the poster (no hover to rely on). -->
    <div class="mt-2 md:hidden">
      <p class="line-clamp-1 text-[13px] font-semibold text-slate-100">{{ movie.title }}</p>
      <p class="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
        <span>{{ movie.year ?? '—' }}</span>
        <SbRating :value="movie.rating" compact />
      </p>
    </div>
  </NuxtLink>
</template>
