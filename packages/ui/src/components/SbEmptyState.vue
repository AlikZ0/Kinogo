<script setup lang="ts">
withDefaults(defineProps<{ title: string; description?: string; icon?: 'search' | 'film' | 'heart' | 'clock' }>(), {
  icon: 'film',
})
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 py-16 text-center">
    <div class="rounded-full bg-white/5 p-4 text-slate-500">
      <svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="1.6">
        <template v-if="icon === 'search'">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" stroke-linecap="round" />
        </template>
        <template v-else-if="icon === 'heart'">
          <path
            d="M12 20s-7-4.5-7-9a4 4 0 017-2.5A4 4 0 0119 11c0 4.5-7 9-7 9z"
            stroke-linecap="round"
          />
        </template>
        <template v-else-if="icon === 'clock'">
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l3 2" stroke-linecap="round" />
        </template>
        <template v-else>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M7 5v14M17 5v14M3 12h18" />
        </template>
      </svg>
    </div>
    <h3 class="text-base font-semibold text-slate-200">{{ title }}</h3>
    <p v-if="description" class="max-w-sm text-sm text-slate-400">{{ description }}</p>
    <slot />
  </div>
</template>
