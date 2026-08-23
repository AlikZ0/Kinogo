<script setup lang="ts">
import { SbButton, SbModal } from '@streambox/ui'

const consent = useConsentStore()

const analytics = ref(consent.analytics)
const advertising = ref(consent.advertising)
const busy = ref(false)

const categories = [
  {
    key: 'essential' as const,
    title: 'Essential',
    description:
      'Sign-in, security (CSRF), your consent choice and playback quality. The service cannot work without these, so they cannot be switched off.',
    locked: true,
  },
  {
    key: 'analytics' as const,
    title: 'Analytics',
    description:
      'First-party, pseudonymised measurement: which pages and titles are opened and where playback stops. Never shared with an advertising network.',
    locked: false,
  },
  {
    key: 'advertising' as const,
    title: 'Advertising',
    description:
      'Lets us request ads from our advertising partners and measure them. With this off, no advertising SDK is loaded at all.',
    locked: false,
  },
]

async function save() {
  busy.value = true
  try {
    await consent.savePreferences({ analytics: analytics.value, advertising: advertising.value })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <SbModal :open="true" title="Cookie preferences" size="lg" @close="consent.preferencesOpen = false">
    <div class="space-y-3">
      <div v-for="category in categories" :key="category.key" class="rounded-lg bg-ink-800/70 p-4">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h3 class="text-sm font-semibold text-white">{{ category.title }}</h3>
            <p class="mt-1 text-xs leading-relaxed text-slate-400">{{ category.description }}</p>
          </div>

          <span v-if="category.locked" class="shrink-0 text-xs font-semibold text-slate-500">
            Always on
          </span>
          <label v-else class="relative inline-flex shrink-0 cursor-pointer items-center">
            <input
              v-if="category.key === 'analytics'"
              v-model="analytics"
              type="checkbox"
              class="peer sr-only"
              :aria-label="`Allow ${category.title}`"
            />
            <input
              v-else
              v-model="advertising"
              type="checkbox"
              class="peer sr-only"
              :aria-label="`Allow ${category.title}`"
            />
            <span
              class="pointer-events-none h-6 w-11 rounded-full bg-ink-600 transition peer-checked:bg-brand-500 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-400"
            />
            <span
              class="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition peer-checked:translate-x-5"
            />
          </label>
        </div>
      </div>
    </div>

    <div class="mt-5 flex flex-col gap-2 sm:flex-row">
      <SbButton :loading="busy" block @click="save">Save preferences</SbButton>
      <SbButton variant="secondary" block :loading="busy" @click="consent.acceptAll()">
        Accept all
      </SbButton>
    </div>
  </SbModal>
</template>
