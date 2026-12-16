<script setup lang="ts">
import {
  AUDIT_ACTION_FILTERS,
  AUDIT_DEFAULT_LIMIT,
  AUDIT_MAX_PAGE,
  type AuditLogPage
} from '#shared/schemas/audit'

useHead({ title: 'Audit log | JodJob' })

const ALL = 'all'
const actionItems = [
  { label: 'ทุกประเภท', value: ALL },
  ...AUDIT_ACTION_FILTERS.map((a) => ({ label: a, value: a }))
]

const filters = reactive({ action: ALL, from: '', to: '' })
const page = ref(1)

// ค่าว่าง/ทุกประเภทไม่ส่งไป server เปลี่ยนตัวกรองแล้วกลับหน้า 1
const query = computed(() => ({
  action: filters.action === ALL ? undefined : filters.action,
  from: filters.from || undefined,
  to: filters.to || undefined,
  page: page.value,
  limit: AUDIT_DEFAULT_LIMIT
}))
watch(filters, () => (page.value = 1))

const { data, error, status } = await useFetch<AuditLogPage>('/api/admin/audit-logs', { query })
const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลด audit log ไม่สำเร็จ')
    : ''
)
// API รับได้ไม่เกิน AUDIT_MAX_PAGE หน้า รายการที่เก่ากว่านั้นต้องกรองช่วงวัน
const lastPage = computed(() =>
  Math.min(AUDIT_MAX_PAGE, Math.max(1, Math.ceil((data.value?.total ?? 0) / AUDIT_DEFAULT_LIMIT)))
)
const truncated = computed(() => (data.value?.total ?? 0) > AUDIT_MAX_PAGE * AUDIT_DEFAULT_LIMIT)

// action เหล่านี้บันทึก actorId เป็นบัญชีที่ถูกลองล็อกอิน ไม่ใช่คนลงมือ
const TARGET_AS_ACTOR = new Set(['login_failed', 'account_locked'])

const dateTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'Asia/Bangkok'
})
</script>

<template>
  <UContainer class="max-w-5xl px-4 py-6">
    <h1 class="mb-4 text-3xl font-extrabold tracking-tight">Audit log</h1>

    <div class="mb-5 flex flex-wrap items-end gap-4">
      <UFormField label="ประเภท" name="action">
        <USelect v-model="filters.action" :items="actionItems" class="w-56" />
      </UFormField>
      <UFormField label="ตั้งแต่วันที่" name="from">
        <UInput v-model="filters.from" type="date" :max="filters.to || undefined" />
      </UFormField>
      <UFormField label="ถึงวันที่" name="to">
        <UInput v-model="filters.to" type="date" :min="filters.from || undefined" />
      </UFormField>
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
            <th class="px-3 py-2 font-semibold">เวลา</th>
            <th class="px-3 py-2 font-semibold">action</th>
            <th class="px-3 py-2 font-semibold">ผู้ทำ</th>
            <th class="px-3 py-2 font-semibold">เป้าหมาย</th>
            <th class="px-3 py-2 font-semibold">IP</th>
            <th class="px-3 py-2 font-semibold">รายละเอียด</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in data?.items" :key="row.id" class="border-b border-concrete align-top">
            <td class="whitespace-nowrap px-3 py-2">
              {{ dateTime.format(new Date(row.createdAt)) }}
            </td>
            <td class="px-3 py-2 font-mono">{{ row.action }}</td>
            <td class="px-3 py-2">
              <span v-if="TARGET_AS_ACTOR.has(row.action)" class="text-muted">บัญชีที่ถูกลอง: </span
              >{{ row.actorName ?? row.actorEmail ?? '-' }}
            </td>
            <td class="px-3 py-2">
              {{ row.targetType ?? '-'
              }}<span v-if="row.targetId" class="text-muted"> {{ row.targetId }}</span>
            </td>
            <td class="px-3 py-2 font-mono">{{ row.ip ?? '-' }}</td>
            <td class="max-w-64 break-words px-3 py-2 font-mono text-xs">
              {{ row.detail ? JSON.stringify(row.detail) : '-' }}
            </td>
          </tr>
          <tr v-if="!data?.items.length">
            <td colspan="6" class="px-3 py-6 text-center text-muted">
              {{ status === 'pending' ? 'กำลังโหลด...' : 'ไม่พบรายการ' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mt-4 flex items-center justify-between gap-3">
      <p class="text-sm text-muted">
        ทั้งหมด {{ data?.total ?? 0 }} รายการ
        <span v-if="truncated">(แสดงได้ {{ AUDIT_MAX_PAGE }} หน้า กรองช่วงวันเพื่อดูรายการที่เก่ากว่า)</span>
      </p>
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
