<script setup lang="ts">
import { SbBadge, SbButton, SbRating, ageRatingLabel, formatDuration } from '@streambox/ui'
import type { MovieDetail } from '@streambox/types'

const props = defineProps<{ movie: MovieDetail }>()

const resumeLabel = computed(() =>
  props.movie.progress && props.movie.progress.percent > 0 && !props.movie.progress.completed
    ? 'Resume'
    : 'Watch now',
)
</script>

<template>
  <section class="relative isolate">
    <div class="absolute inset-0 -z-10">
      <img
        v-if="movie.backdropUrl"
        :src="movie.backdropUrl"
        :alt="''"
        class="h-full w-full object-cover object-center"
        fetchpriority="high"
        decoding="async"
      />
      <div class="absolute inset-0 bg-hero-fade" />
      <div class="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/70 to-transparent" />
    </div>

    <div class="sb-container flex min-h-[62vh] flex-col justify-end pb-10 pt-24 sm:min-h-[70vh] sm:pb-16">
      <div class="max-w-2xl">
        <div class="mb-3 flex flex-wrap items-center gap-2">
          <SbBadge tone="brand">{{ movie.type === 'SERIES' ? 'Series' : 'Featured film' }}</SbBadge>
          <SbBadge v-if="movie.ageRating" outline>{{ ageRatingLabel(movie.ageRating) }}</SbBadge>
          <SbRating :value="movie.rating" />
        </div>

        <h1 class="text-balance text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
          {{ movie.title }}
        </h1>

        <p class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-300">
          <span v-if="movie.year">{{ movie.year }}</span>
          <span v-if="movie.duration" class="text-slate-500">•</span>
          <span v-if="movie.duration">{{ formatDuration(movie.duration) }}</span>
          <span v-if="movie.genres.length" class="text-slate-500">•</span>
          <span>{{ movie.genres.map((genre) => genre.name).join(', ') }}</span>
        </p>

        <p v-if="movie.description" class="mt-4 line-clamp-3 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
          {{ movie.description }}
        </p>

        <div class="mt-6 flex flex-wrap items-center gap-3">
          <SbButton size="lg" @click="navigateTo(`/watch/${movie.slug}`)">
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor" aria-hidden="true">
              <path d="M8 5l11 7-11 7z" />
            </svg>
            {{ resumeLabel }}
          </SbButton>
          <SbButton variant="ghost" size="lg" @click="navigateTo(`/movie/${movie.slug}`)">
            More details
          </SbButton>
        </div>
      </div>
    </div>
  </section>
</template>
