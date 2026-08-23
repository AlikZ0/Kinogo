<script setup lang="ts">
import type { MovieSummary } from '@streambox/types'

const props = withDefaults(
  defineProps<{
    title: string
    items: MovieSummary[]
    to?: string
    loading?: boolean
  }>(),
  {},
)

const scroller = ref<HTMLElement | null>(null)

/** Scrolls by ~90% of the viewport width so a card is never cut in half. */
function scrollBy(direction: -1 | 1) {
  const element = scroller.value
  if (!element) return
  element.scrollBy({ left: direction * element.clientWidth * 0.9, behavior: 'smooth' })
}
</script>

<template>
  <section v-if="loading || items.length" class="py-4 sm:py-6">
    <div class="sb-container mb-3 flex items-end justify-between gap-4">
      <h2 class="text-lg font-bold tracking-tight text-white sm:text-xl">{{ title }}</h2>
      <div class="flex items-center gap-2">
        <NuxtLink v-if="to" :to="to" class="text-xs font-semibold text-brand-200 hover:text-white">
          See all
        </NuxtLink>
        <!-- Arrow controls are pointer-only; touch uses native scrolling. -->
        <div class="hidden items-center gap-1 lg:flex">
          <button
            type="button"
            class="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Scroll left"
            @click="scrollBy(-1)"
          >
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 6l-6 6 6 6" stroke-linecap="round" />
            </svg>
          </button>
          <button
            type="button"
            class="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Scroll right"
            @click="scrollBy(1)"
          >
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 6l6 6-6 6" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </div>
    </div>

    <div ref="scroller" class="sb-row-scroll sb-container">
      <template v-if="loading">
        <div v-for="index in 8" :key="index" class="w-[144px] shrink-0 sm:w-[168px] lg:w-[196px]">
          <div class="sb-skeleton aspect-[2/3] w-full" />
        </div>
      </template>
      <MovieCard v-for="movie in items" v-else :key="movie.id" :movie="movie" width="rail" />
    </div>
  </section>
</template>
