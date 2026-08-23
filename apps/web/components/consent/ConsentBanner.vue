<script setup lang="ts">
import { SbButton } from '@streambox/ui'

const consent = useConsentStore()
const busy = ref(false)

async function choose(action: 'all' | 'essential') {
  busy.value = true
  try {
    if (action === 'all') await consent.acceptAll()
    else await consent.rejectNonEssential()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <!--
    Consent gate. No analytics or advertising request is made until a choice is
    recorded; "Reject non-essential" is presented with the same prominence as
    "Accept all", which is what makes the choice a real one.
  -->
  <div
    class="fixed inset-x-0 bottom-0 z-[70] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:p-5"
    role="dialog"
    aria-modal="false"
    aria-labelledby="consent-title"
  >
    <div class="sb-card mx-auto max-w-4xl p-4 shadow-2xl ring-1 ring-white/10 sm:p-5">
      <h2 id="consent-title" class="text-base font-bold text-white">
        We use cookies and advertising technology to improve the service
      </h2>
      <p class="mt-2 text-sm leading-relaxed text-slate-300">
        Essential cookies keep you signed in and are always on. With your permission we also
        measure how the service is used and show advertising that funds the free plan. You can
        change your mind at any time from the footer.
        <NuxtLink to="/cookie-policy" class="text-brand-200 underline decoration-dotted">
          Cookie policy
        </NuxtLink>
      </p>

      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <SbButton :loading="busy" block class="sm:w-auto" @click="choose('all')">
          Accept all
        </SbButton>
        <SbButton variant="secondary" :loading="busy" block class="sm:w-auto" @click="choose('essential')">
          Reject non-essential
        </SbButton>
        <SbButton variant="ghost" block class="sm:ml-auto sm:w-auto" @click="consent.openPreferences()">
          Manage preferences
        </SbButton>
      </div>
    </div>
  </div>
</template>
