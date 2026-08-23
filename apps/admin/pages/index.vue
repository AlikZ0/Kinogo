<script setup lang="ts">
import { formatCompactNumber, formatMoney } from '@streambox/ui'
import type { AdminDashboardStats } from '@streambox/types'

const api = useApi()
const days = ref(14)

const { data, pending, refresh } = await useAsyncData(
  'dashboard',
  () => api<{ stats: AdminDashboardStats }>('/admin/dashboard', { query: { days: days.value } }),
  { watch: [days] },
)

const stats = computed(() => data.value?.stats ?? null)

useHead({ title: 'Dashboard · StreamBox Admin' })
</script>

<template>
  <div>
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-white">Dashboard</h1>
        <p class="mt-1 text-sm text-slate-400">Platform health and advertising performance.</p>
      </div>
      <div class="flex items-center gap-2">
        <select v-model.number="days" class="sb-input w-auto py-2" aria-label="Reporting window">
          <option :value="7">Last 7 days</option>
          <option :value="14">Last 14 days</option>
          <option :value="30">Last 30 days</option>
          <option :value="90">Last 90 days</option>
        </select>
        <button
          type="button"
          class="rounded-lg bg-ink-700 px-3 py-2 text-sm text-slate-200 hover:bg-ink-600"
          @click="refresh()"
        >
          Refresh
        </button>
      </div>
    </div>

    <div v-if="pending && !stats" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div v-for="index in 8" :key="index" class="sb-skeleton h-24" />
    </div>

    <template v-else-if="stats">
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Users"
          :value="formatCompactNumber(stats.users.total)"
          :hint="`+${stats.users.newLast7Days} in the last 7 days`"
        />
        <StatCard
          label="Premium subscribers"
          :value="formatCompactNumber(stats.users.premium)"
          tone="accent"
          :hint="`${stats.subscriptions.active} active subscriptions`"
        />
        <StatCard
          label="Titles"
          :value="formatCompactNumber(stats.movies.total)"
          :hint="`${stats.movies.published} published · ${stats.movies.draft} draft`"
        />
        <StatCard
          label="Views"
          :value="formatCompactNumber(stats.views.total)"
          tone="brand"
          :hint="`${formatCompactNumber(stats.views.last7Days)} in the last 7 days`"
        />
        <StatCard
          label="Watch time"
          :value="`${formatCompactNumber(Math.round(stats.watchTime.totalMinutes / 60))} h`"
          :hint="`${formatCompactNumber(stats.watchTime.last7DaysMinutes)} min in the last 7 days`"
        />
        <StatCard
          label="Ad impressions"
          :value="formatCompactNumber(stats.ads.impressions)"
          :hint="`${formatCompactNumber(stats.ads.completions)} completed · ${formatCompactNumber(stats.ads.skips)} skipped`"
        />
        <StatCard
          label="Ad CTR"
          :value="`${stats.ads.ctr}%`"
          tone="success"
          :hint="`${formatCompactNumber(stats.ads.clicks)} clicks`"
        />
        <StatCard
          label="Revenue (estimate)"
          :value="formatMoney(stats.ads.revenuePlaceholderCents + stats.subscriptions.mrrPlaceholderCents)"
          tone="accent"
          hint="Placeholder — use the network's own reporting"
        />
      </div>

      <div class="mt-5">
        <TimelineChart :points="stats.timeline" />
      </div>

      <div class="mt-5 grid gap-4 lg:grid-cols-2">
        <section class="adm-stat">
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Most watched titles
          </h2>
          <table class="adm-table">
            <thead>
              <tr><th>Title</th><th class="text-right">Views</th></tr>
            </thead>
            <tbody>
              <tr v-for="movie in stats.topMovies" :key="movie.id">
                <td class="truncate">{{ movie.title }}</td>
                <td class="text-right font-mono">{{ formatCompactNumber(movie.views) }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="adm-stat">
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Revenue breakdown (estimate)
          </h2>
          <table class="adm-table">
            <tbody>
              <tr>
                <td>Advertising</td>
                <td class="text-right font-mono">{{ formatMoney(stats.ads.revenuePlaceholderCents) }}</td>
              </tr>
              <tr>
                <td>Subscriptions (MRR)</td>
                <td class="text-right font-mono">{{ formatMoney(stats.subscriptions.mrrPlaceholderCents) }}</td>
              </tr>
              <tr>
                <td class="font-semibold text-white">Total</td>
                <td class="text-right font-mono font-semibold text-white">
                  {{ formatMoney(stats.ads.revenuePlaceholderCents + stats.subscriptions.mrrPlaceholderCents) }}
                </td>
              </tr>
            </tbody>
          </table>
          <p class="mt-3 text-xs leading-relaxed text-slate-500">
            Advertising revenue is derived from a fixed placeholder eCPM. Replace it with figures
            from your ad network's reporting API before treating these numbers as real.
          </p>
        </section>
      </div>
    </template>
  </div>
</template>
