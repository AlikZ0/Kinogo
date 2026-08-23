<script setup lang="ts">
const consent = useConsentStore()
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-ink-950">
    <AppHeader />

    <!-- Bottom padding leaves room for the mobile navigation bar. -->
    <main class="flex-1 pb-24 pt-16 md:pb-10 md:pt-20">
      <slot />
    </main>

    <AppFooter />
    <MobileNav />

    <!--
      Client-only on purpose: these depend on a per-visitor cookie, and the
      surrounding HTML is edge-cached, so they must never be baked into it.
    -->
    <ClientOnly>
      <ConsentBanner v-if="consent.showBanner" />
      <ConsentPreferences v-if="consent.preferencesOpen" />
    </ClientOnly>
  </div>
</template>
