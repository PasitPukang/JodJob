<script setup lang="ts">
import {
  ASSIGN_MAX_STUDENTS,
  type AdvisorOption,
  type AssignAdvisorResponse,
  type CohortItem,
  type CohortStudent
} from '#shared/schemas/cohort'

useHead({ title: 'รุ่นและจับคู่อาจารย์ | JodJob' })

interface ApiError {
  data?: { message?: string; data?: { issues?: Array<{ message: string }> } }
}
// ข้อความ error ของ server (ภาษาไทย) ถ้ามี issues ต่อช่องให้ต่อท้าย
function messageOf(e: unknown, fallback: string) {
  const d = (e as ApiError)?.data
  const issues = d?.data?.issues?.map((i) => i.message).join(', ')
  return issues ? `${d?.message ?? fallback}: ${issues}` : (d?.message ?? fallback)
}

// ---------- รุ่น ----------

const {
  data: cohorts,
  error: cohortsLoadError,
  refresh: refreshCohorts
} = await useFetch<CohortItem[]>('/api/admin/cohorts', { default: () => [] })

const form = reactive({ name: '', startDate: '', endDate: '' })
const editingId = ref<string | null>(null)
const saving = ref(false)
const cohortError = ref('')

function resetForm() {
  Object.assign(form, { name: '', startDate: '', endDate: '' })
  editingId.value = null
  cohortError.value = ''
}

function startEdit(c: CohortItem) {
  Object.assign(form, { name: c.name, startDate: c.startDate, endDate: c.endDate })
  editingId.value = c.id
  cohortError.value = ''
}

async function saveCohort() {
  saving.value = true
  cohortError.value = ''
  try {
    await $fetch(editingId.value ? `/api/admin/cohorts/${editingId.value}` : '/api/admin/cohorts', {
      method: editingId.value ? 'PATCH' : 'POST',
      body: { ...form }
    })
    resetForm()
    await refreshCohorts()
  } catch (e) {
    cohortError.value = messageOf(e, 'บันทึกรุ่นไม่สำเร็จ')
  } finally {
    saving.value = false
  }
}

// ---------- จับคู่อาจารย์ ----------

const { data: advisors, error: advisorsLoadError } = await useFetch<AdvisorOption[]>(
  '/api/admin/cohorts/advisors',
  { default: () => [] }
)
const advisorItems = computed(() =>
  advisors.value.map((a) => ({ label: `${a.name} (${a.email})`, value: a.id }))
)
const cohortItems = computed(() => cohorts.value.map((c) => ({ label: c.name, value: c.id })))

const cohortId = ref<string | undefined>()
const advisorId = ref<string | undefined>()
const roster = ref<CohortStudent[]>([])
const selected = ref<string[]>([])
const loadingRoster = ref(false)
const assigning = ref(false)
const assignError = ref('')
const assignNotice = ref('')

async function loadRoster() {
  selected.value = []
  roster.value = []
  const id = cohortId.value
  if (!id) return
  loadingRoster.value = true
  assignError.value = ''
  try {
    const rows = await $fetch<CohortStudent[]>(`/api/admin/cohorts/${id}/students`)
    // สลับรุ่นเร็วๆ แล้ว response เก่ามาถึงทีหลัง ให้ทิ้งไป
    if (id === cohortId.value) roster.value = rows
  } catch (e) {
    if (id === cohortId.value) assignError.value = messageOf(e, 'โหลดรายชื่อนักศึกษาไม่สำเร็จ')
  } finally {
    if (id === cohortId.value) loadingRoster.value = false
  }
}
watch(cohortId, () => {
  assignNotice.value = ''
  loadRoster()
})

const allSelected = computed(
  () => roster.value.length > 0 && selected.value.length === roster.value.length
)
function toggleAll(on: boolean | 'indeterminate') {
  selected.value = on === true ? roster.value.map((s) => s.id) : []
}
function toggleOne(id: string, on: boolean | 'indeterminate') {
  selected.value = on === true ? [...selected.value, id] : selected.value.filter((x) => x !== id)
}

const overLimit = computed(() => selected.value.length > ASSIGN_MAX_STUDENTS)
const canAssign = computed(
  () => selected.value.length > 0 && !overLimit.value && !!advisorId.value && !assigning.value
)

async function assign() {
  if (!canAssign.value) return
  assigning.value = true
  assignError.value = ''
  assignNotice.value = ''
  try {
    const res = await $fetch<AssignAdvisorResponse>('/api/admin/assign-advisor', {
      method: 'POST',
      body: { studentIds: selected.value, advisorId: advisorId.value }
    })
    assignNotice.value = `เปลี่ยนอาจารย์ ${res.changed} คน${res.unchanged ? ` (ข้าม ${res.unchanged} คนที่มีอาจารย์คนนี้อยู่แล้ว)` : ''}`
    await loadRoster()
  } catch (e) {
    assignError.value = messageOf(e, 'จับคู่ไม่สำเร็จ')
  } finally {
    assigning.value = false
  }
}

// error ตอนโหลดรุ่นและรายชื่ออาจารย์ (useFetch) แสดงที่หัวหน้า
const loadError = computed(() =>
  cohortsLoadError.value
    ? messageOf(cohortsLoadError.value, 'โหลดรายการรุ่นไม่สำเร็จ')
    : advisorsLoadError.value
      ? messageOf(advisorsLoadError.value, 'โหลดรายชื่ออาจารย์ไม่สำเร็จ')
      : ''
)

const btnClass = 'min-h-11 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85'
</script>

<template>
  <UContainer class="max-w-4xl px-4 py-6">
    <h1 class="mb-6 text-3xl font-extrabold tracking-tight">รุ่นและจับคู่อาจารย์</h1>

    <UAlert
      v-if="loadError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <section aria-labelledby="cohort-heading" class="mb-10">
      <h2 id="cohort-heading" class="mb-3 text-xl font-bold">รุ่น</h2>

      <form class="mb-3 flex flex-wrap items-end gap-4" @submit.prevent="saveCohort">
        <UFormField label="ชื่อรุ่น" name="name" required>
          <UInput v-model="form.name" placeholder="เช่น 2/2569" maxlength="100" />
        </UFormField>
        <UFormField label="วันเริ่ม" name="startDate" required>
          <UInput v-model="form.startDate" type="date" :max="form.endDate || undefined" />
        </UFormField>
        <UFormField label="วันจบ" name="endDate" required>
          <UInput v-model="form.endDate" type="date" :min="form.startDate || undefined" />
        </UFormField>
        <UButton
          type="submit"
          :label="editingId ? 'บันทึกการแก้ไข' : 'สร้างรุ่น'"
          :loading="saving"
          :disabled="!form.name.trim() || !form.startDate || !form.endDate"
          :class="btnClass"
        />
        <UButton
          v-if="editingId"
          label="ยกเลิก"
          color="neutral"
          variant="outline"
          class="min-h-11"
          @click="resetForm"
        />
      </form>

      <UAlert
        v-if="cohortError"
        class="mb-3"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="cohortError"
        role="alert"
      />

      <div class="overflow-x-auto border border-concrete">
        <table class="w-full min-w-120 text-left text-sm">
          <thead class="border-b border-concrete bg-elevated">
            <tr>
              <th class="px-3 py-2 font-semibold">ชื่อรุ่น</th>
              <th class="px-3 py-2 font-semibold">วันเริ่ม</th>
              <th class="px-3 py-2 font-semibold">วันจบ</th>
              <th class="px-3 py-2 font-semibold">นักศึกษา</th>
              <th class="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in cohorts" :key="c.id" class="border-b border-concrete">
              <td class="px-3 py-2 font-semibold">{{ c.name }}</td>
              <td class="px-3 py-2">{{ c.startDate }}</td>
              <td class="px-3 py-2">{{ c.endDate }}</td>
              <td class="px-3 py-2">{{ c.studentCount }}</td>
              <td class="px-3 py-2 text-right">
                <UButton
                  label="แก้ไข"
                  size="sm"
                  color="neutral"
                  variant="outline"
                  :aria-label="`แก้ไขรุ่น ${c.name}`"
                  @click="startEdit(c)"
                />
              </td>
            </tr>
            <tr v-if="!cohorts.length">
              <td colspan="5" class="px-3 py-6 text-center text-muted">ยังไม่มีรุ่น</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section aria-labelledby="assign-heading">
      <h2 id="assign-heading" class="mb-3 text-xl font-bold">จับคู่อาจารย์ที่ปรึกษา</h2>

      <div class="mb-4 flex flex-wrap items-end gap-4">
        <UFormField label="รุ่น" name="cohort">
          <USelect v-model="cohortId" :items="cohortItems" placeholder="เลือกรุ่น" class="w-56" />
        </UFormField>
        <UFormField label="อาจารย์ที่ปรึกษา" name="advisor">
          <USelect
            v-model="advisorId"
            :items="advisorItems"
            placeholder="เลือกอาจารย์"
            class="w-72"
          />
        </UFormField>
        <UButton
          :label="`จับคู่ ${selected.length} คน`"
          :loading="assigning"
          :disabled="!canAssign"
          :class="btnClass"
          @click="assign"
        />
      </div>

      <UAlert
        v-if="overLimit"
        class="mb-3"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :description="`เลือกได้ครั้งละไม่เกิน ${ASSIGN_MAX_STUDENTS} คน กรุณาเอาออกบางคน`"
      />
      <UAlert
        v-if="assignError"
        class="mb-3"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="assignError"
        role="alert"
      />
      <UAlert
        v-if="assignNotice"
        class="mb-3"
        color="success"
        variant="subtle"
        icon="i-lucide-circle-check"
        :description="assignNotice"
        role="status"
      />

      <div v-if="cohortId" class="overflow-x-auto border border-concrete">
        <table class="w-full min-w-120 text-left text-sm">
          <thead class="border-b border-concrete bg-elevated">
            <tr>
              <th class="w-12 px-3 py-2">
                <UCheckbox
                  :model-value="allSelected"
                  aria-label="เลือกนักศึกษาทั้งหมด"
                  @update:model-value="toggleAll"
                />
              </th>
              <th class="px-3 py-2 font-semibold">รหัส</th>
              <th class="px-3 py-2 font-semibold">ชื่อ</th>
              <th class="px-3 py-2 font-semibold">อาจารย์ปัจจุบัน</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in roster" :key="s.id" class="border-b border-concrete">
              <td class="px-3 py-2">
                <UCheckbox
                  :model-value="selected.includes(s.id)"
                  :aria-label="`เลือก ${s.name}`"
                  @update:model-value="(on) => toggleOne(s.id, on)"
                />
              </td>
              <td class="px-3 py-2 font-mono">{{ s.studentCode }}</td>
              <td class="px-3 py-2">{{ s.name }}</td>
              <td class="px-3 py-2">{{ s.advisorName ?? 'ยังไม่มี' }}</td>
            </tr>
            <tr v-if="!roster.length">
              <td colspan="4" class="px-3 py-6 text-center text-muted">
                {{ loadingRoster ? 'กำลังโหลด...' : 'ไม่มีนักศึกษาในรุ่นนี้' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="text-sm text-muted">เลือกรุ่นเพื่อดูรายชื่อนักศึกษา</p>
    </section>
  </UContainer>
</template>
