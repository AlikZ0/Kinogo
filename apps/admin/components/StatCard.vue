<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    value: string | number
    hint?: string
    tone?: 'neutral' | 'brand' | 'accent' | 'success'
  }>(),
  { tone: 'neutral' },
)
</script>

<template>
  <div class="adm-stat">
    <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ label }}</p>
    <p
      class="mt-1.5 text-2xl font-extrabold tracking-tight"
      :class="{
        neutral: 'text-white',
        brand: 'text-brand-200',
        accent: 'text-accent-400',
        success: 'text-success-400',
      }[tone]"
    >
      {{ value }}
    </p>
    <p v-if="hint" class="mt-1 text-xs text-slate-500">{{ hint }}</p>
  </div>
</template>
