<script setup lang="ts">
const props = defineProps<{
  points: Array<{ date: string; views: number; impressions: number; clicks: number }>
  height?: number
}>()

const height = computed(() => props.height ?? 160)
const width = 640

/**
 * Inline SVG sparkline set — no charting dependency for three simple series,
 * and it renders identically on the server and in a screenshot.
 */
const series = computed(() => {
  const points = props.points
  if (points.length === 0) return []
  const max = Math.max(1, ...points.flatMap((p) => [p.views, p.impressions, p.clicks]))
  const stepX = points.length > 1 ? width / (points.length - 1) : width

  const build = (key: 'views' | 'impressions' | 'clicks', color: string, label: string) => ({
    label,
    color,
    total: points.reduce((sum, point) => sum + point[key], 0),
    path: points
      .map((point, index) => {
        const x = index * stepX
        const y = height.value - (point[key] / max) * (height.value - 12) - 6
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' '),
  })

  return [
    build('views', '#5c80ff', 'Views'),
    build('impressions', '#f9b73e', 'Ad impressions'),
    build('clicks', '#4ade80', 'Ad clicks'),
  ]
})
</script>

<template>
  <div class="adm-stat">
    <div class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
      <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Last {{ points.length }} days</p>
      <span v-for="line in series" :key="line.label" class="flex items-center gap-1.5 text-xs text-slate-400">
        <span class="h-2 w-2 rounded-full" :style="{ background: line.color }" />
        {{ line.label }}
        <span class="font-semibold text-slate-200">{{ line.total.toLocaleString() }}</span>
      </span>
    </div>

    <svg
      :viewBox="`0 0 ${width} ${height}`"
      class="h-40 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label="Views, ad impressions and ad clicks over time"
    >
      <line
        v-for="fraction in [0.25, 0.5, 0.75]"
        :key="fraction"
        x1="0"
        :y1="height * fraction"
        :x2="width"
        :y2="height * fraction"
        stroke="rgba(255,255,255,0.06)"
        stroke-width="1"
      />
      <path
        v-for="line in series"
        :key="line.label"
        :d="line.path"
        fill="none"
        :stroke="line.color"
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
      />
    </svg>

    <div class="mt-1 flex justify-between text-[10px] text-slate-600">
      <span>{{ points[0]?.date }}</span>
      <span>{{ points[points.length - 1]?.date }}</span>
    </div>
  </div>
</template>
