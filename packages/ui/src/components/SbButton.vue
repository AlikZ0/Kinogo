<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'
    size?: 'sm' | 'md' | 'lg'
    block?: boolean
    loading?: boolean
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { variant: 'primary', size: 'md', type: 'button' },
)

const classes = computed(() => [
  'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition',
  'touch-control no-tap-highlight disabled:opacity-50 disabled:pointer-events-none',
  {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-6 py-3 text-base',
  }[props.size],
  {
    primary: 'bg-brand-500 text-white hover:bg-brand-400 active:bg-brand-600',
    secondary: 'bg-ink-700 text-slate-100 hover:bg-ink-600 ring-1 ring-white/10',
    ghost: 'bg-white/5 text-slate-200 hover:bg-white/10',
    danger: 'bg-danger-500 text-white hover:bg-danger-400',
    accent: 'bg-accent-500 text-ink-950 hover:bg-accent-400',
  }[props.variant],
  props.block ? 'w-full' : '',
])
</script>

<template>
  <button :type="type" :class="classes" :disabled="disabled || loading">
    <span
      v-if="loading"
      class="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
      aria-hidden="true"
    />
    <slot />
  </button>
</template>
