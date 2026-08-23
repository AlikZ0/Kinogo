<script setup lang="ts">
withDefaults(defineProps<{ size?: number; label?: string }>(), { size: 24, label: 'Loading' })
</script>

<template>
  <span class="inline-flex items-center gap-2 text-slate-400" role="status" :aria-label="label">
    <span
      class="animate-spin rounded-full border-2 border-current border-t-transparent"
      :style="{ width: `${size}px`, height: `${size}px` }"
    />
    <slot />
  </span>
</template>
