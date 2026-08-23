<script setup lang="ts">
import { SbButton } from '@streambox/ui'
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const isNotFound = computed(() => props.error.statusCode === 404)

useSeoMeta({
  title: () => (isNotFound.value ? 'Page not found' : 'Something went wrong'),
  robots: 'noindex,nofollow',
})
</script>

<template>
  <div class="grid min-h-dvh place-items-center bg-ink-950 px-6 text-center">
    <div class="max-w-md">
      <p class="text-6xl font-black tracking-tight text-ink-600">{{ error.statusCode }}</p>
      <h1 class="mt-3 text-2xl font-extrabold text-white">
        {{ isNotFound ? 'We could not find that page' : 'Something went wrong' }}
      </h1>
      <p class="mt-2 text-sm leading-relaxed text-slate-400">
        {{
          isNotFound
            ? 'The title may have been removed, or the link is out of date.'
            : 'The error has been logged. Please try again in a moment.'
        }}
      </p>
      <div class="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <SbButton @click="clearError({ redirect: '/' })">Back to home</SbButton>
        <SbButton variant="ghost" @click="clearError({ redirect: '/movies' })">
          Browse the catalogue
        </SbButton>
      </div>
    </div>
  </div>
</template>
