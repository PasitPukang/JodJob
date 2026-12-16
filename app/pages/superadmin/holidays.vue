<script setup lang="ts">
import {
  HOLIDAY_IMPORT_MAX_ROWS,
  type HolidayCsvError,
  type HolidayImportResult,
  type HolidayItem
} from '#shared/schemas/holiday'
import { todayInBangkok } from '#shared/schemas/log'

useHead({ title: 'วันหยุด | JodJob' })

interface ApiError {
  data?: {
    message?: string
    data?: { issues?: Array<{ message: string }>; errors?: HolidayCsvError[] }
  }
}
function messageOf(e: unknown, fallback: string) {
  const d = (e as ApiError)?.data
  const issues = d?.data?.issues?.map((i) => i.message).join(', ')
  return issues ? `${d?.message ?? fallback}: ${issues}` : (d?.message ?? fallback)
}

const thisYear = Number(todayInBangkok().slice(0, 4))
const year = ref(thisYear)
const yearItems = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => ({
  label: `${y} (พ.ศ. ${y + 543})`,
  value: y
}))
const {
  data: list,
  error: loadErr,
  refresh
} = await useFetch<HolidayItem[]>('/api/superadmin/holidays', {
  query: computed(() => ({ year: year.value })),
  default: () => []
})

// วันที่เป็น YYYY-MM-DD ล้วน แสดงด้วย UTC จึงไม่เลื่อนวันตาม timezone ของเครื่อง
const dateFormat = new Intl.DateTimeFormat('th-TH', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})
const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`))

const form = reactive({ date: '', name: '' })
const saving = ref(false)
const formError = ref('')
async function add() {
  saving.value = true
  formError.value = ''
  try {
    await $fetch('/api/superadmin/holidays', { method: 'POST', body: { ...form } })
    Object.assign(form, { date: '', name: '' })
    await refresh()
  } catch (e) {
    formError.value = messageOf(e, 'เพิ่มวันหยุดไม่สำเร็จ')
  } finally {
    saving.value = false
  }
}

const deleteError = ref('')
async function remove(h: HolidayItem) {
  if (!confirm(`ลบวันหยุด "${h.name}" (${formatDate(h.date)})?`)) return
  deleteError.value = ''
  try {
    await $fetch(`/api/superadmin/holidays/${h.date}`, { method: 'DELETE' })
    await refresh()
  } catch (e) {
    deleteError.value = messageOf(e, 'ลบวันหยุดไม่สำเร็จ')
  }
}

const file = ref<File | null>(null)
const importing = ref(false)
const importError = ref('')
const rowErrors = ref<HolidayCsvError[]>([])
const importResult = ref<HolidayImportResult | null>(null)
function onPick(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
  importError.value = ''
  rowErrors.value = []
  importResult.value = null
}
async function runImport() {
  if (!file.value) return
  importing.value = true
  importError.value = ''
  rowErrors.value = []
  importResult.value = null
  try {
    importResult.value = await $fetch<HolidayImportResult>('/api/superadmin/holidays/import', {
      method: 'POST',
      body: { csv: await file.value.text() }
    })
    await refresh()
  } catch (e) {
    importError.value = messageOf(e, 'นำเข้าไม่สำเร็จ')
    rowErrors.value = (e as ApiError)?.data?.data?.errors ?? []
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <UContainer class="max-w-4xl px-4 py-6">
    <h1 class="mb-2 text-3xl font-extrabold tracking-tight">วันหยุด</h1>
    <p class="mb-6 text-sm text-muted">วันหยุดไม่นับเป็นวันขาดในปฏิทินนักศึกษา หน้าอาจารย์ และภาพรวมแอดมิน</p>

    <section aria-labelledby="add-title" class="mb-8">
      <h2 id="add-title" class="mb-3 text-xl font-bold">เพิ่มวันหยุด</h2>
      <form class="grid gap-4 sm:grid-cols-[auto_1fr_auto] sm:items-end" @submit.prevent="add">
        <UFormField label="วันที่" name="date" required>
          <UInput v-model="form.date" type="date" />
        </UFormField>
        <UFormField label="ชื่อวันหยุด" name="name" required>
          <UInput v-model="form.name" :maxlength="200" class="w-full" />
        </UFormField>
        <UButton
          type="submit"
          label="เพิ่ม"
          class="min-h-11"
          :loading="saving"
          :disabled="saving || !form.date || !form.name.trim()"
        />
      </form>
      <p v-if="formError" class="mt-2 text-sm text-error" role="alert">{{ formError }}</p>
    </section>

    <section aria-labelledby="import-title" class="mb-8">
      <h2 id="import-title" class="mb-2 text-xl font-bold">นำเข้าจาก CSV</h2>
      <p class="mb-3 text-sm text-muted">
        ไฟล์ CSV แบบ UTF-8 หัวตาราง <code>date,name</code> วันที่เป็น ค.ศ. เช่น
        <code>2027-01-01,วันขึ้นปีใหม่</code> ไม่เกิน {{ HOLIDAY_IMPORT_MAX_ROWS }} แถว
        มีแถวผิดแม้แถวเดียวจะไม่บันทึกเลย วันที่มีอยู่แล้วจะข้าม
      </p>
      <div class="flex flex-wrap items-center gap-3">
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="เลือกไฟล์ CSV"
          class="min-h-11 text-sm"
          @change="onPick"
        />
        <UButton
          label="นำเข้า"
          class="min-h-11"
          :loading="importing"
          :disabled="!file || importing"
          @click="runImport"
        />
      </div>
      <UAlert
        v-if="importResult"
        class="mt-3"
        color="success"
        variant="subtle"
        icon="i-lucide-circle-check"
        :description="`เพิ่ม ${importResult.inserted} วัน ข้าม ${importResult.skipped} วัน (มีอยู่แล้ว)`"
        role="status"
      />
      <div v-if="importError" class="mt-3" role="alert">
        <p class="text-sm text-error">{{ importError }}</p>
        <ul v-if="rowErrors.length" class="mt-1 list-inside list-disc text-sm text-error">
          <li v-for="r in rowErrors" :key="r.row">แถว {{ r.row }}: {{ r.message }}</li>
        </ul>
      </div>
    </section>

    <section aria-labelledby="list-title">
      <div class="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 id="list-title" class="text-xl font-bold">รายการวันหยุด</h2>
        <UFormField label="ปี" name="year">
          <USelect v-model="year" :items="yearItems" class="w-48" />
        </UFormField>
      </div>
      <UAlert
        v-if="loadErr"
        class="mb-3"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="messageOf(loadErr, 'โหลดวันหยุดไม่สำเร็จ')"
        role="alert"
      />
      <p v-if="deleteError" class="mb-3 text-sm text-error" role="alert">{{ deleteError }}</p>
      <div class="overflow-x-auto border border-concrete">
        <table class="w-full min-w-120 text-left text-sm">
          <thead class="border-b border-concrete bg-elevated">
            <tr>
              <th class="px-3 py-2 font-semibold">วันที่</th>
              <th class="px-3 py-2 font-semibold">ชื่อวันหยุด</th>
              <th class="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in list" :key="h.date" class="border-b border-concrete">
              <td class="whitespace-nowrap px-3 py-2">{{ formatDate(h.date) }}</td>
              <td class="px-3 py-2">{{ h.name }}</td>
              <td class="px-3 py-2 text-right">
                <UButton
                  label="ลบ"
                  size="sm"
                  color="error"
                  variant="outline"
                  :aria-label="`ลบวันหยุด ${h.name}`"
                  @click="remove(h)"
                />
              </td>
            </tr>
            <tr v-if="!list.length">
              <td colspan="3" class="px-3 py-6 text-center text-muted">ยังไม่มีวันหยุดในปีนี้</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <UButton to="/admin" label="กลับหน้าแอดมิน" variant="link" class="mt-4 px-0" />
  </UContainer>
</template>
