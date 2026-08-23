<script setup lang="ts">
defineProps<{ title: string; updated: string }>()
</script>

<template>
  <article class="sb-container max-w-3xl py-8">
    <h1 class="text-3xl font-extrabold tracking-tight text-white">{{ title }}</h1>
    <p class="mt-2 text-sm text-slate-500">Last updated {{ updated }}</p>

    <div
      class="mt-8 space-y-5 text-sm leading-relaxed text-slate-300
             [&_a]:text-brand-200 [&_a]:underline [&_a]:decoration-dotted
             [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-white
             [&_h3]:mt-5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-slate-100
             [&_li]:ml-5 [&_li]:list-disc [&_li]:marker:text-slate-600
             [&_table]:w-full [&_table]:text-left [&_td]:border-t [&_td]:border-white/10 [&_td]:py-2 [&_td]:pr-4
             [&_th]:pb-2 [&_th]:pr-4 [&_th]:text-xs [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-slate-500
             [&_ul]:space-y-1.5"
    >
      <slot />
    </div>

    <p class="mt-10 rounded-lg border border-white/10 bg-ink-900/60 p-4 text-xs leading-relaxed text-slate-500">
      This document is a template written for a demo deployment. Before going live, have it reviewed
      against the law that applies to your users and your actual data processing.
    </p>
  </article>
</template>
