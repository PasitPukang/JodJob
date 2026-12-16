<script setup lang="ts">
import { ROLES, ROLE_LABEL } from '#shared/schemas/auth'
import { GROUP_LABEL, OVERVIEW_GROUPS, type OverviewGroup } from '#shared/schemas/overview'
import {
  USERS_DEFAULT_LIMIT,
  type AdminCreateResponse,
  type AdminUserPage
} from '#shared/schemas/user-admin'

useHead({ title: 'จัดการผู้ใช้ | JodJob' })

const ALL = 'all'
const roleItems = [
  { label: 'ทุก role', value: ALL },
  ...ROLES.map((r) => ({ label: ROLE_LABEL[r], value: r }))
]

const { data: cohortList } = await useFetch<Array<{ id: string; name: string }>>(
  '/api/admin/users/cohorts'
)
const cohortItems = computed(() => [
  { label: 'ทุกรุ่น', value: ALL },
  ...(cohortList.value ?? []).map((c) => ({ label: c.name, value: c.id }))
])

// ตัวกรองเริ่มต้นจาก URL (ลิงก์จากหน้าภาพรวม ADM-6)
const route = useRoute()
const fromQuery = (key: string) => (typeof route.query[key] === 'string' ? route.query[key] : '')
const initialRole = fromQuery('role')
const filters = reactive({
  q: '',
  role: (ROLES as readonly string[]).includes(initialRole) ? initialRole : ALL,
  cohortId: fromQuery('cohortId') || ALL
})
const initialGroup = fromQuery('group')
const group = ref<OverviewGroup | undefined>(
  (OVERVIEW_GROUPS as readonly string[]).includes(initialGroup)
    ? (initialGroup as OverviewGroup)
    : undefined
)
const page = ref(1)
// พิมพ์คำค้นแล้วรอ 300ms ค่อยยิง API
const q = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => filters.q,
  (v) => {
    clearTimeout(timer)
    timer = setTimeout(() => (q.value = v), 300)
  }
)
onBeforeUnmount(() => clearTimeout(timer))

const query = computed(() => ({
  q: q.value.trim() || undefined,
  role: filters.role === ALL ? undefined : filters.role,
  cohortId: filters.cohortId === ALL ? undefined : filters.cohortId,
  group: group.value,
  page: page.value,
  limit: USERS_DEFAULT_LIMIT
}))
watch([q, () => filters.role, () => filters.cohortId, group], () => (page.value = 1))

const { data, error, status, refresh } = await useFetch<AdminUserPage>('/api/admin/users', {
  query
})
const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลดรายชื่อไม่สำเร็จ')
    : ''
)
const lastPage = computed(() =>
  Math.max(1, Math.ceil((data.value?.total ?? 0) / USERS_DEFAULT_LIMIT))
)

// เพิ่มบัญชีแอดมิน (SYS-1) เฉพาะซูเปอร์แอดมิน (server ตรวจซ้ำ)
const { user: me } = useUserSession()
const isSuper = computed(() => me.value?.role === 'superadmin')
const newAdmin = reactive({ email: '', name: '' })
const creating = ref(false)
const addError = ref('')
// รหัสเริ่มต้นแสดงครั้งเดียว ไม่เก็บลง storage ออกจากหน้าแล้วล้างทิ้ง
const created = ref<{ email: string; password: string } | null>(null)
const clearCreated = () => {
  created.value = null
}
onBeforeRouteLeave(clearCreated)
onBeforeUnmount(clearCreated)

async function createAdmin() {
  creating.value = true
  addError.value = ''
  created.value = null
  try {
    const res = await $fetch<AdminCreateResponse>('/api/admin/users', {
      method: 'POST',
      body: newAdmin
    })
    created.value = { email: res.user.email, password: res.password }
    newAdmin.email = ''
    newAdmin.name = ''
    await refresh()
  } catch (e) {
    addError.value = (e as { data?: { message?: string } })?.data?.message ?? 'เพิ่มแอดมินไม่สำเร็จ'
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <UContainer class="max-w-5xl px-4 py-6">
    <UButton to="/admin" label="กลับหน้าแอดมิน" variant="link" class="px-0" />
    <h1 class="mb-4 text-3xl font-extrabold tracking-tight">จัดการผู้ใช้</h1>

    <section v-if="isSuper" class="mb-6 border border-concrete p-4" aria-labelledby="add-admin">
      <h2 id="add-admin" class="mb-3 text-lg font-bold">เพิ่มแอดมิน</h2>
      <form class="flex flex-wrap items-end gap-3" @submit.prevent="createAdmin">
        <UFormField label="อีเมล" name="email" required>
          <UInput v-model="newAdmin.email" type="email" maxlength="255" class="w-64" />
        </UFormField>
        <UFormField label="ชื่อ" name="name" required>
          <UInput v-model="newAdmin.name" maxlength="200" class="w-64" />
        </UFormField>
        <UButton
          type="submit"
          label="เพิ่มแอดมิน"
          class="min-h-11"
          :loading="creating"
          :disabled="creating"
        />
      </form>
      <div aria-live="polite">
        <UAlert
          v-if="addError"
          class="mt-3"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="addError"
          role="alert"
        />
        <UAlert
          v-if="created"
          class="mt-3"
          color="warning"
          variant="subtle"
          icon="i-lucide-key-round"
          :title="`รหัสผ่านเริ่มต้นของ ${created.email} (แสดงครั้งเดียว)`"
        >
          <template #description>
            <code class="select-all font-mono text-lg">{{ created.password }}</code>
          </template>
          <template #actions>
            <UButton
              label="คัดลอกแล้ว/ปิด"
              color="neutral"
              variant="outline"
              class="min-h-11"
              @click="clearCreated"
            />
          </template>
        </UAlert>
      </div>
    </section>

    <div class="mb-5 flex flex-wrap items-end gap-4">
      <UFormField label="ค้นหา" name="q">
        <UInput
          v-model="filters.q"
          placeholder="ชื่อ อีเมล หรือรหัสนักศึกษา"
          icon="i-lucide-search"
          class="w-72"
        />
      </UFormField>
      <UFormField label="Role" name="role">
        <USelect v-model="filters.role" :items="roleItems" class="w-44" />
      </UFormField>
      <UFormField label="รุ่น" name="cohortId">
        <USelect v-model="filters.cohortId" :items="cohortItems" class="w-44" />
      </UFormField>
    </div>

    <div v-if="group" class="mb-5 flex flex-wrap items-center gap-2">
      <span class="text-sm">กลุ่มจากหน้าภาพรวม:</span>
      <UBadge color="neutral" variant="subtle" :label="GROUP_LABEL[group]" />
      <UButton label="ล้างกลุ่ม" variant="link" class="min-h-11 px-0" @click="group = undefined" />
    </div>

    <UAlert
      v-if="loadError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <div class="overflow-x-auto border border-concrete">
      <table class="w-full min-w-176 text-left text-sm">
        <thead class="border-b border-concrete bg-elevated">
          <tr>
            <th class="px-3 py-2 font-semibold">ชื่อ</th>
            <th class="px-3 py-2 font-semibold">อีเมล</th>
            <th class="px-3 py-2 font-semibold">Role</th>
            <th class="px-3 py-2 font-semibold">รหัสนักศึกษา</th>
            <th class="px-3 py-2 font-semibold">รุ่น</th>
            <th class="px-3 py-2 font-semibold">สถานะ</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in data?.items" :key="u.id" class="border-b border-concrete">
            <td class="px-3 py-2">
              <NuxtLink :to="`/admin/users/${u.id}`" class="font-semibold underline">
                {{ u.name }}
              </NuxtLink>
            </td>
            <td class="px-3 py-2">{{ u.email }}</td>
            <td class="px-3 py-2">{{ ROLE_LABEL[u.role] }}</td>
            <td class="px-3 py-2 font-mono">{{ u.studentCode ?? '-' }}</td>
            <td class="px-3 py-2">{{ u.cohortName ?? '-' }}</td>
            <td class="px-3 py-2">
              <UBadge v-if="!u.isActive" color="neutral" variant="subtle" label="ปิดใช้งาน" />
              <UBadge v-else-if="u.locked" color="error" variant="subtle" label="ล็อกอยู่" />
              <UBadge v-else color="success" variant="subtle" label="ใช้งาน" />
            </td>
          </tr>
          <tr v-if="!data?.items.length">
            <td colspan="6" class="px-3 py-6 text-center text-muted">
              {{ status === 'pending' ? 'กำลังโหลด...' : 'ไม่พบผู้ใช้' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mt-4 flex items-center justify-between gap-3">
      <p class="text-sm text-muted">ทั้งหมด {{ data?.total ?? 0 }} คน</p>
      <div class="flex items-center gap-2">
        <UButton
          label="ก่อนหน้า"
          color="neutral"
          variant="outline"
          class="min-h-11"
          :disabled="page <= 1"
          @click="page--"
        />
        <span class="text-sm">หน้า {{ page }} / {{ lastPage }}</span>
        <UButton
          label="ถัดไป"
          color="neutral"
          variant="outline"
          class="min-h-11"
          :disabled="page >= lastPage"
          @click="page++"
        />
      </div>
    </div>
  </UContainer>
</template>
