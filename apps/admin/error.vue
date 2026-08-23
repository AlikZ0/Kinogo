<script setup lang="ts">
import { SbButton } from '@streambox/ui'
import type { NuxtError } from '#app'

defineProps<{ error: NuxtError }>()
</script>

<template>
  <div class="grid min-h-dvh place-items-center bg-ink-950 px-6 text-center">
    <div class="max-w-md">
      <p class="text-5xl font-black text-ink-600">{{ error.statusCode }}</p>
      <h1 class="mt-3 text-xl font-bold text-white">{{ error.message || 'Something went wrong' }}</h1>
      <SbButton class="mt-6" @click="clearError({ redirect: '/' })">Back to dashboard</SbButton>
    </div>
  </div>
</template>
