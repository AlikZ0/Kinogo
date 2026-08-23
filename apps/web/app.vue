<script setup lang="ts">
const config = useRuntimeConfig()

useHead({
  titleTemplate: (title) => (title ? `${title} · ${config.public.siteName}` : config.public.siteName),
})
</script>

<template>
  <div>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>
