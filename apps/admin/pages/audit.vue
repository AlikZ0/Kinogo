<script setup lang="ts">
import { SbPagination } from '@streambox/ui'

interface AuditRow {
  id: string
  action: string
  entity: string
  entityId: string | null
  meta: Record<string, unknown>
  createdAt: string
  actor: { id: string; email: string; role: string } | null
}

const api = useApi()
const page = ref(1)
const entity = ref('')

const { data, pending } = await useAsyncData(
  'audit',
  () =>
    api<{ items: AuditRow[]; meta: { totalPages: number; total: number } }>('/admin/audit', {
      query: { page: page.value, perPage: 30, ...(entity.value ? { entity: entity.value } : {}) },
    }),
  { watch: [page, entity] },
)

const ENTITIES = ['User', 'Movie', 'Genre', 'AdPlacement', 'Subscription', 'Asset', 'RefreshToken']

/** Timestamps are shown to the second: an audit trail needs the exact moment. */
function timestamp(value: string) {
  return new Date(value).toISOString().replace('T', ' ').slice(0, 19)
}
</script>

<template>
  <div>
    <h1 class="text-2xl font-extrabold tracking-tight text-white">Audit log</h1>
    <p class="mt-1 text-sm text-slate-400">
      {{ data?.meta.total ?? 0 }} recorded actions. Append-only.
    </p>

    <select v-model="entity" class="sb-input mt-4 w-auto" aria-label="Filter by entity">
      <option value="">All entities</option>
      <option v-for="value in ENTITIES" :key="value" :value="value">{{ value }}</option>
    </select>

    <div class="mt-4 overflow-x-auto rounded-xl bg-ink-850 ring-1 ring-white/5">
      <table class="adm-table min-w-[820px]">
        <thead>
          <tr>
            <th>When (UTC)</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Entity</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="pending && !data">
            <td colspan="5" class="py-8 text-center text-slate-500">Loading…</td>
          </tr>
          <tr v-for="row in data?.items ?? []" :key="row.id">
            <td class="whitespace-nowrap font-mono text-xs text-slate-400">
              {{ timestamp(row.createdAt) }}
            </td>
            <td>
              <span v-if="row.actor" class="text-slate-200">{{ row.actor.email }}</span>
              <span v-else class="text-slate-600">system</span>
            </td>
            <td class="font-semibold text-white">{{ row.action }}</td>
            <td class="text-slate-400">
              {{ row.entity }}<span v-if="row.entityId" class="text-slate-600">:{{ row.entityId.slice(0, 8) }}</span>
            </td>
            <td class="max-w-[320px] truncate font-mono text-xs text-slate-500">
              {{ Object.keys(row.meta ?? {}).length ? JSON.stringify(row.meta) : '—' }}
            </td>
          </tr>
          <tr v-if="!pending && data?.items.length === 0">
            <td colspan="5" class="py-8 text-center text-slate-500">Nothing recorded yet.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mt-5">
      <SbPagination :page="page" :total-pages="data?.meta.totalPages ?? 1" @change="(next) => (page = next)" />
    </div>
  </div>
</template>
