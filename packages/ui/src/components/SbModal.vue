<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useId, watch } from 'vue'

const props = withDefaults(
  defineProps<{ open: boolean; title?: string; size?: 'sm' | 'md' | 'lg'; dismissible?: boolean }>(),
  { size: 'md', dismissible: true },
)
const emit = defineEmits<{ close: [] }>()

/** Links the dialog to its heading so assistive tech announces a name. */
const titleId = `sb-modal-${useId()}`
const labelledBy = computed(() => (props.title ? titleId : undefined))

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.open && props.dismissible) emit('close')
}

function lockScroll(locked: boolean) {
  if (typeof document === 'undefined') return
  document.body.style.overflow = locked ? 'hidden' : ''
}

onMounted(() => {
  if (typeof document !== 'undefined') document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('keydown', onKey)
  lockScroll(false)
})
watch(() => props.open, (open) => lockScroll(open))
</script>

<template>
  <Transition name="sb-modal">
    <div
      v-if="open"
      class="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="labelledBy"
      @click.self="dismissible && emit('close')"
    >
      <div
        class="sb-card sb-safe-bottom max-h-[92dvh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-xl"
        :class="{ sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-3xl' }[size]"
      >
        <div v-if="title || dismissible" class="mb-4 flex items-start justify-between gap-4">
          <h2 v-if="title" :id="titleId" class="text-lg font-semibold text-white">{{ title }}</h2>
          <button
            v-if="dismissible"
            type="button"
            class="touch-control -m-1 rounded-md p-1 text-slate-400 hover:text-white"
            aria-label="Close"
            @click="emit('close')"
          >
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
            </svg>
          </button>
        </div>
        <slot />
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.sb-modal-enter-active,
.sb-modal-leave-active {
  transition: opacity 0.2s ease;
}
.sb-modal-enter-from,
.sb-modal-leave-to {
  opacity: 0;
}
</style>
