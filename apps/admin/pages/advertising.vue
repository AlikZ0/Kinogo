<script setup lang="ts">
import { SbBadge, SbButton, formatMoney } from '@streambox/ui'
import type { AdFrequencyPolicy } from '@streambox/config'
import type { AdPlacementDto } from '@streambox/types'

interface AdStatRow {
  placement: AdPlacementDto
  requests: number
  loaded: number
  impressions: number
  starts: number
  quartile25: number
  quartile50: number
  quartile75: number
  completes: number
  skips: number
  clicks: number
  errors: number
  ctr: number
  completionRate: number
  revenuePlaceholderCents: number
}

const api = useApi()
const auth = useAuthStore()

const days = ref(30)
const busyId = ref<string | null>(null)
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)
const editing = ref<string | null>(null)

const AD_TYPES = ['BANNER', 'PREROLL', 'MIDROLL', 'POSTROLL', 'NATIVE'] as const

const draft = reactive({
  name: '',
  slug: '',
  type: 'BANNER' as (typeof AD_TYPES)[number],
  provider: 'mock',
  enabled: true,
  configText: '{}',
})

const { data: placementData, refresh: refreshPlacements } = await useAsyncData('placements', () =>
  api<{ items: AdPlacementDto[]; policy: AdFrequencyPolicy; providers: string[] }>(
    '/admin/placements',
  ),
)

const { data: statsData, refresh: refreshStats } = await useAsyncData(
  'ad-stats',
  () => api<{ items: AdStatRow[] }>('/admin/ad-stats', { query: { days: days.value } }),
  { watch: [days] },
)

const totals = computed(() => {
  const rows = statsData.value?.items ?? []
  const sum = (key: keyof AdStatRow) =>
    rows.reduce((total, row) => total + (Number(row[key]) || 0), 0)
  const impressions = sum('impressions')
  const clicks = sum('clicks')
  return {
    requests: sum('requests'),
    impressions,
    clicks,
    completes: sum('completes'),
    skips: sum('skips'),
    errors: sum('errors'),
    ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
    revenue: sum('revenuePlaceholderCents'),
  }
})

function startCreate() {
  Object.assign(draft, {
    name: '',
    slug: '',
    type: 'BANNER',
    provider: 'mock',
    enabled: true,
    configText: '{}',
  })
  editing.value = 'new'
}

function startEdit(placement: AdPlacementDto) {
  Object.assign(draft, {
    name: placement.name,
    slug: placement.slug,
    type: placement.type,
    provider: placement.provider,
    enabled: placement.enabled,
    configText: JSON.stringify(placement.config ?? {}, null, 2),
  })
  editing.value = placement.id
}

async function submit() {
  failure.value = null
  let config: Record<string, unknown>
  try {
    config = JSON.parse(draft.configText || '{}')
  } catch {
    failure.value = { code: 'INVALID_JSON', message: 'Configuration must be valid JSON.', fields: {} }
    return
  }

  busyId.value = editing.value
  try {
    const body = {
      name: draft.name.trim(),
      slug: draft.slug.trim(),
      type: draft.type,
      provider: draft.provider,
      enabled: draft.enabled,
      config,
    }
    if (editing.value && editing.value !== 'new') {
      await api(`/admin/placements/${editing.value}`, { method: 'PATCH', body })
    } else {
      await api('/admin/placements', { method: 'POST', body })
    }
    editing.value = null
    await Promise.all([refreshPlacements(), refreshStats()])
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not save this placement.')
  } finally {
    busyId.value = null
  }
}

async function toggle(placement: AdPlacementDto) {
  busyId.value = placement.id
  try {
    await api(`/admin/placements/${placement.id}`, {
      method: 'PATCH',
      body: { enabled: !placement.enabled },
    })
    await Promise.all([refreshPlacements(), refreshStats()])
  } finally {
    busyId.value = null
  }
}

async function remove(placement: AdPlacementDto) {
  if (!confirm(`Delete the “${placement.name}” placement and its event history?`)) return
  busyId.value = placement.id
  try {
    await api(`/admin/placements/${placement.id}`, { method: 'DELETE' })
    await Promise.all([refreshPlacements(), refreshStats()])
  } finally {
    busyId.value = null
  }
}

useHead({ title: 'Advertising · StreamBox Admin' })
</script>

<template>
  <div>
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-white">Advertising</h1>
        <p class="mt-1 text-sm text-slate-400">Placements, providers, frequency and performance.</p>
      </div>
      <div class="flex items-center gap-2">
        <select v-model.number="days" class="sb-input w-auto py-2" aria-label="Reporting window">
          <option :value="7">Last 7 days</option>
          <option :value="30">Last 30 days</option>
          <option :value="90">Last 90 days</option>
        </select>
        <SbButton @click="startCreate">Add placement</SbButton>
      </div>
    </div>

    <!-- Totals -->
    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Ad requests" :value="totals.requests.toLocaleString()" />
      <StatCard label="Impressions" :value="totals.impressions.toLocaleString()" tone="brand" />
      <StatCard
        label="CTR"
        :value="`${totals.ctr}%`"
        tone="success"
        :hint="`${totals.clicks.toLocaleString()} clicks`"
      />
      <StatCard
        label="Revenue (estimate)"
        :value="formatMoney(totals.revenue)"
        tone="accent"
        hint="Placeholder eCPM"
      />
    </div>

    <!-- Global policy -->
    <section v-if="placementData?.policy" class="adm-stat mt-5">
      <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
        Global frequency policy
      </h2>
      <dl class="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="(value, key) in placementData.policy" :key="key" class="flex justify-between gap-3">
          <dt class="truncate text-slate-400">{{ key }}</dt>
          <dd class="font-mono text-slate-200">
            {{ Array.isArray(value) ? (value.length ? value.join(', ') : 'none') : String(value) }}
          </dd>
        </div>
      </dl>
      <p class="mt-3 text-xs leading-relaxed text-slate-500">
        These come from the API environment. A placement's own <code>config</code> may override any
        numeric or boolean key above — useful for making one slot stricter than the default.
      </p>
    </section>

    <!-- Placements -->
    <div class="mt-5 overflow-x-auto rounded-xl bg-ink-850 ring-1 ring-white/5">
      <table class="adm-table min-w-[1000px]">
        <thead>
          <tr>
            <th>Placement</th>
            <th>Type</th>
            <th>Provider</th>
            <th>Enabled</th>
            <th class="text-right">Requests</th>
            <th class="text-right">Impressions</th>
            <th class="text-right">Clicks</th>
            <th class="text-right">CTR</th>
            <th class="text-right">Completed</th>
            <th class="text-right">Skipped</th>
            <th class="text-right">Errors</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in statsData?.items ?? []" :key="row.placement.id">
            <td>
              <p class="font-semibold text-white">{{ row.placement.name }}</p>
              <p class="text-xs text-slate-500">{{ row.placement.slug }}</p>
            </td>
            <td>{{ row.placement.type }}</td>
            <td>{{ row.placement.provider }}</td>
            <td>
              <SbBadge :tone="row.placement.enabled ? 'success' : 'neutral'">
                {{ row.placement.enabled ? 'on' : 'off' }}
              </SbBadge>
            </td>
            <td class="text-right font-mono">{{ row.requests.toLocaleString() }}</td>
            <td class="text-right font-mono">{{ row.impressions.toLocaleString() }}</td>
            <td class="text-right font-mono">{{ row.clicks.toLocaleString() }}</td>
            <td class="text-right font-mono">{{ row.ctr }}%</td>
            <td class="text-right font-mono">{{ row.completes.toLocaleString() }}</td>
            <td class="text-right font-mono">{{ row.skips.toLocaleString() }}</td>
            <td class="text-right font-mono" :class="row.errors > 0 ? 'text-danger-400' : ''">
              {{ row.errors.toLocaleString() }}
            </td>
            <td>
              <div class="flex justify-end gap-1.5">
                <SbButton size="sm" variant="secondary" @click="startEdit(row.placement)">Edit</SbButton>
                <SbButton
                  size="sm"
                  :variant="row.placement.enabled ? 'ghost' : 'primary'"
                  :loading="busyId === row.placement.id"
                  @click="toggle(row.placement)"
                >
                  {{ row.placement.enabled ? 'Disable' : 'Enable' }}
                </SbButton>
                <SbButton
                  v-if="auth.canDelete"
                  size="sm"
                  variant="danger"
                  :loading="busyId === row.placement.id"
                  @click="remove(row.placement)"
                >
                  Delete
                </SbButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Editor -->
    <section v-if="editing" class="sb-card mt-5 p-5">
      <h2 class="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
        {{ editing === 'new' ? 'New placement' : 'Edit placement' }}
      </h2>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label class="sb-label" for="p-name">Name</label>
          <input id="p-name" v-model="draft.name" class="sb-input" type="text" maxlength="80" />
        </div>
        <div>
          <label class="sb-label" for="p-slug">Slug</label>
          <input id="p-slug" v-model="draft.slug" class="sb-input" type="text" />
        </div>
        <div>
          <label class="sb-label" for="p-type">Type</label>
          <select id="p-type" v-model="draft.type" class="sb-input">
            <option v-for="type in AD_TYPES" :key="type" :value="type">{{ type }}</option>
          </select>
        </div>
        <div>
          <label class="sb-label" for="p-provider">Provider</label>
          <select id="p-provider" v-model="draft.provider" class="sb-input">
            <option v-for="provider in placementData?.providers ?? ['mock']" :key="provider" :value="provider">
              {{ provider }}
            </option>
          </select>
        </div>
        <div class="sm:col-span-2 lg:col-span-4">
          <label class="sb-label" for="p-config">Configuration (JSON)</label>
          <textarea
            id="p-config"
            v-model="draft.configText"
            class="sb-input min-h-32 font-mono text-xs"
            rows="6"
            spellcheck="false"
          />
          <p class="mt-1 text-xs leading-relaxed text-slate-500">
            Provider settings (<code>adUnitPath</code>, <code>slotId</code>, <code>clientId</code>,
            sizes) plus optional overrides of the frequency policy, e.g.
            <code>{ "MAX_MIDROLL_PER_HOUR": 1, "skipAfterSeconds": 5 }</code>.
          </p>
        </div>
        <label class="flex items-end gap-2 text-sm text-slate-300">
          <input v-model="draft.enabled" type="checkbox" class="accent-brand-400" />
          Enabled
        </label>
      </div>

      <p v-if="failure" class="mt-3 rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
        {{ failure.message }}
      </p>

      <div class="mt-4 flex gap-2">
        <SbButton :loading="busyId === editing" @click="submit">Save placement</SbButton>
        <SbButton variant="ghost" @click="editing = null">Cancel</SbButton>
      </div>
    </section>
  </div>
</template>
