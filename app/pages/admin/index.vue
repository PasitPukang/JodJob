<script setup lang="ts">
import type { CohortItem } from '#shared/schemas/cohort'
import { todayInBangkok } from '#shared/schemas/log'
import {
  GROUP_LABEL,
  REPORT_GROUPS,
  type AdminOverview,
  type OverviewGroup
} from '#shared/schemas/overview'

useHead({ title: 'แอดมิน | JodJob' })

const route = useRoute()
const { data: cohortList } = await useFetch<CohortItem[]>('/api/admin/cohorts')
const cohortItems = computed(() =>
  (cohortList.value ?? []).map((c) => ({ label: c.name, value: c.id }))
)
// ค่าเริ่มต้น: รุ่นใน URL > รุ่นที่กำลังฝึกงานอยู่วันนี้ > รุ่นที่เริ่มล่าสุด
function defaultCohort(): string | undefined {
  const list = cohortList.value ?? []
  const fromUrl = typeof route.query.cohortId === 'string' ? route.query.cohortId : undefined
  if (fromUrl && list.some((c) => c.id === fromUrl)) return fromUrl
  const today = todayInBangkok()
  const current = list.find((c) => c.startDate <= today && today <= c.endDate)
  return (current ?? [...list].sort((a, b) => b.startDate.localeCompare(a.startDate))[0])?.id
}
const cohortId = ref(defaultCohort())
// เก็บรุ่นที่เลือกไว้ใน URL กดย้อนกลับจากหน้ารายชื่อแล้วยังอยู่รุ่นเดิม
watch(cohortId, (id) => navigateTo({ query: { ...route.query, cohortId: id } }, { replace: true }))

const { data: overview, error: overviewError } = await useFetch<AdminOverview>(
  '/api/admin/overview',
  {
    query: computed(() => ({ cohortId: cohortId.value })),
    immediate: !!cohortId.value,
    watch: [cohortId]
  }
)
const followUp: OverviewGroup[] = ['no_advisor', 'no_company', 'missing_logs']
const usersLink = (query: Record<string, string>) => ({
  path: '/admin/users',
  query: { cohortId: cohortId.value, ...query }
})

const { user } = useUserSession()
const menu = computed(() => [
  { to: '/admin/import', label: 'นำเข้ารายชื่อนักศึกษา', hint: 'อัปโหลด CSV สร้างบัญชีนักศึกษา' },
  { to: '/admin/cohorts', label: 'รุ่นและจับคู่อาจารย์', hint: 'สร้างรุ่น จับคู่อาจารย์ที่ปรึกษา' },
  { to: '/admin/companies', label: 'บริษัทที่ฝึกงาน', hint: 'รายชื่อบริษัท ที่อยู่ และพิกัด' },
  { to: '/admin/users', label: 'จัดการผู้ใช้', hint: 'เปิด/ปิดบัญชี และบทบาท' },
  { to: '/admin/audit', label: 'Audit log', hint: 'ดูประวัติการใช้งานระบบ' },
  // SYS-2: เมนูนี้เห็นเฉพาะซูเปอร์แอดมิน (ด่านจริงคือ requireRole ที่ API)
  ...(user.value?.role === 'superadmin'
    ? [{ to: '/superadmin/settings', label: 'ตั้งค่าระบบ', hint: 'วันล็อกบันทึก ไฟล์แนบ รหัสผ่าน session' }]
    : []),
  ...(user.value?.role === 'superadmin'
    ? [{ to: '/superadmin/status', label: 'สถานะระบบ', hint: 'ฐานข้อมูล เวอร์ชัน และโหมดปิดปรับปรุง' }]
    : []),
  ...(user.value?.role === 'superadmin'
    ? [{ to: '/superadmin/holidays', label: 'วันหยุด', hint: 'วันหยุดที่ไม่นับเป็นวันขาด นำเข้า CSV' }]
    : [])
])
</script>

<template>
  <UContainer class="max-w-4xl px-4 py-6">
    <h1 class="mb-6 text-3xl font-extrabold tracking-tight">หน้าแอดมิน</h1>

    <section aria-labelledby="overview-title" class="mb-8">
      <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 id="overview-title" class="text-xl font-bold">ภาพรวมรุ่น</h2>
        <UFormField v-if="cohortItems.length" label="รุ่น" name="cohortId">
          <USelect v-model="cohortId" :items="cohortItems" class="w-56" />
        </UFormField>
      </div>

      <p v-if="!cohortItems.length" class="text-muted">
        ยังไม่มีรุ่น
        <NuxtLink to="/admin/cohorts" class="underline">สร้างรุ่น</NuxtLink>
      </p>
      <UAlert
        v-else-if="overviewError"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        description="โหลดภาพรวมไม่สำเร็จ"
        role="alert"
      />
      <template v-else-if="overview">
        <ul class="mb-4 grid gap-3 sm:grid-cols-4">
          <li>
            <NuxtLink :to="usersLink({ role: 'student' })" class="overview-tile">
              <span class="text-3xl font-extrabold">{{ overview.students }}</span>
              <span class="text-sm text-muted">นักศึกษา</span>
            </NuxtLink>
          </li>
          <li v-for="g in followUp" :key="g">
            <NuxtLink :to="usersLink({ group: g })" class="overview-tile">
              <span class="text-3xl font-extrabold">{{ overview.groups[g] }}</span>
              <span class="text-sm text-muted">{{ GROUP_LABEL[g] }}</span>
            </NuxtLink>
          </li>
        </ul>
        <h3 class="mb-2 font-semibold">เล่มรายงาน</h3>
        <ul class="grid gap-3 sm:grid-cols-5">
          <li v-for="g in REPORT_GROUPS" :key="g">
            <NuxtLink :to="usersLink({ group: g })" class="overview-tile">
              <span class="text-2xl font-extrabold">{{ overview.groups[g] }}</span>
              <span class="text-sm text-muted">{{ GROUP_LABEL[g] }}</span>
            </NuxtLink>
          </li>
        </ul>
        <p class="mt-3 text-sm text-muted">นับเฉพาะบัญชีนักศึกษาที่เปิดใช้งาน</p>
      </template>
    </section>

    <h2 class="mb-4 text-xl font-bold">เมนู</h2>
    <ul class="grid gap-3 sm:grid-cols-2">
      <li v-for="m in menu" :key="m.to">
        <NuxtLink
          :to="m.to"
          class="block min-h-11 border border-concrete p-4 hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span class="block font-bold">{{ m.label }}</span>
          <span class="text-sm text-muted">{{ m.hint }}</span>
        </NuxtLink>
      </li>
    </ul>
    <UButton to="/" label="กลับหน้าแรก" variant="link" class="mt-4 px-0" />
  </UContainer>
</template>

<style scoped>
.overview-tile {
  display: flex;
  min-height: 2.75rem;
  flex-direction: column;
  gap: 0.25rem;
  border: 1px solid var(--color-concrete);
  padding: 1rem;
}
.overview-tile:hover {
  background: var(--ui-bg-elevated);
}
.overview-tile:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
</style>
