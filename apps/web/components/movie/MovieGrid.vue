<script setup lang="ts">
import { SbEmptyState } from '@streambox/ui'
import type { MovieSummary } from '@streambox/types'

withDefaults(
  defineProps<{
    items: MovieSummary[]
    loading?: boolean
    skeletonCount?: number
    emptyTitle?: string
    emptyDescription?: string
  }>(),
  {
    skeletonCount: 12,
    emptyTitle: 'Nothing here yet',
    emptyDescription: 'Try removing a filter or searching for something else.',
  },
)
</script>

<template>
  <div>
    <div
      v-if="loading || items.length"
      class="grid grid-cols-2 gap-3 xs:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-8"
    >
      <template v-if="loading">
        <div v-for="index in skeletonCount" :key="index">
          <div class="sb-skeleton aspect-[2/3] w-full" />
        </div>
      </template>
      <MovieCard v-for="movie in items" v-else :key="movie.id" :movie="movie" />
    </div>

    <SbEmptyState v-else :title="emptyTitle" :description="emptyDescription" icon="search" />
  </div>
</template>
