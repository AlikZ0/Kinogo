<script setup lang="ts">
import { SbBadge, SbButton, SbPagination, formatDate } from '@streambox/ui'
import type { Role } from '@streambox/types'

interface AdminUser {
  id: string
  email: string
  displayName: string | null
  role: Role
  plan: 'FREE' | 'PREMIUM'
  emailVerified: boolean
  isActive: boolean
  lastLoginAt: string | null
  createdAt: string
  watchedCount: number
  favoriteCount: number
}

const api = useApi()
const auth = useAuthStore()

const page = ref(1)
const search = ref('')
const role = ref('')
const plan = ref('')
const debouncedSearch = refDebounced(search, 300)
const busyId = ref<string | null>(null)
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)

const ROLES: Role[] = ['USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN']

const { data, pending, refresh } = await useAsyncData(
  'admin-users',
  () =>
    api<{ items: AdminUser[]; meta: { totalPages: number; total: number } }>('/admin/users', {
      query: {
        page: page.value,
        perPage: 20,
        ...(debouncedSearch.value ? { q: debouncedSearch.value } : {}),
        ...(role.value ? { role: role.value } : {}),
        ...(plan.value ? { plan: plan.value } : {}),
      },
    }),
  { watch: [page, debouncedSearch, role, plan] },
)

async function update(user: AdminUser, body: Record<string, unknown>) {
  busyId.value = user.id
  failure.value = null
  try {
    await api(`/admin/users/${user.id}`, { method: 'PATCH', body })
    await refresh()
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not update this account.')
  } finally {
    busyId.value = null
  }
}

useHead({ title: 'Users · StreamBox Admin' })
</script>

<template>
  <div>
    <h1 class="text-2xl font-extrabold tracking-tight text-white">Users</h1>
    <p class="mt-1 text-sm text-slate-400">{{ data?.meta.total ?? 0 }} accounts</p>

    <div class="mb-4 mt-4 flex flex-wrap gap-2">
      <input
        v-model="search"
        class="sb-input max-w-xs"
        type="search"
        placeholder="Search email or name…"
        aria-label="Search users"
      />
      <select v-model="role" class="sb-input w-auto" aria-label="Filter by role">
        <option value="">Any role</option>
        <option v-for="value in ROLES" :key="value" :value="value">{{ value }}</option>
      </select>
      <select v-model="plan" class="sb-input w-auto" aria-label="Filter by plan">
        <option value="">Any plan</option>
        <option value="FREE">Free</option>
        <option value="PREMIUM">Premium</option>
      </select>
    </div>

    <p v-if="failure" class="mb-3 rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
      {{ failure.message }}
    </p>

    <div class="overflow-x-auto rounded-xl bg-ink-850 ring-1 ring-white/5">
      <table class="adm-table min-w-[900px]">
        <thead>
          <tr>
            <th>Account</th>
            <th>Role</th>
            <th>Plan</th>
            <th>Verified</th>
            <th class="text-right">Watched</th>
            <th class="text-right">Saved</th>
            <th>Last sign-in</th>
            <th>Joined</th>
            <th class="text-right">Status</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="pending && !data">
            <td colspan="9" class="py-8 text-center text-slate-500">Loading…</td>
          </tr>
          <tr v-for="user in data?.items ?? []" :key="user.id">
            <td>
              <p class="font-semibold text-white">{{ user.displayName || '—' }}</p>
              <p class="text-xs text-slate-500">{{ user.email }}</p>
            </td>
            <td>
              <select
                class="sb-input w-auto py-1.5 text-xs"
                :value="user.role"
                :disabled="busyId === user.id || user.id === auth.user?.id"
                :aria-label="`Role for ${user.email}`"
                @change="update(user, { role: ($event.target as HTMLSelectElement).value })"
              >
                <option v-for="value in ROLES" :key="value" :value="value">{{ value }}</option>
              </select>
            </td>
            <td>
              <SbBadge :tone="user.plan === 'PREMIUM' ? 'accent' : 'neutral'">{{ user.plan }}</SbBadge>
            </td>
            <td>
              <SbBadge :tone="user.emailVerified ? 'success' : 'neutral'">
                {{ user.emailVerified ? 'yes' : 'no' }}
              </SbBadge>
            </td>
            <td class="text-right font-mono">{{ user.watchedCount }}</td>
            <td class="text-right font-mono">{{ user.favoriteCount }}</td>
            <td class="whitespace-nowrap text-slate-400">{{ formatDate(user.lastLoginAt) }}</td>
            <td class="whitespace-nowrap text-slate-400">{{ formatDate(user.createdAt) }}</td>
            <td class="text-right">
              <SbButton
                size="sm"
                :variant="user.isActive ? 'ghost' : 'primary'"
                :loading="busyId === user.id"
                :disabled="user.id === auth.user?.id"
                @click="update(user, { isActive: !user.isActive })"
              >
                {{ user.isActive ? 'Deactivate' : 'Reactivate' }}
              </SbButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="mt-3 text-xs text-slate-500">
      Deactivating or changing a role revokes that account's live sessions immediately.
    </p>

    <div class="mt-5">
      <SbPagination :page="page" :total-pages="data?.meta.totalPages ?? 1" @change="(next) => (page = next)" />
    </div>
  </div>
</template>
