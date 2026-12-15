<script setup lang="ts">
import type {
  ImportCommitResponse,
  ImportInvalidResponse,
  ImportPreviewResponse,
  ImportRow,
  ImportRowError
} from '#shared/schemas/import'

useHead({ title: 'นำเข้ารายชื่อ | JodJob' })

const file = ref<File | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const rowErrors = ref<ImportRowError[]>([])
const preview = ref<ImportRow[]>([])
// รหัสผ่านเริ่มต้นแสดงครั้งเดียวที่นี่ ไม่เก็บลง storage ปิดหน้าแล้วหายไป
const created = ref<ImportCommitResponse['created']>([])

function reset() {
  errorMessage.value = ''
  rowErrors.value = []
  preview.value = []
  created.value = []
}

function onPick(event: Event) {
  reset()
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
}

function formOf(f: File) {
  const body = new FormData()
  body.append('file', f)
  return body
}

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } })?.data?.message ?? fallback
}

async function validate() {
  if (!file.value) return
  reset()
  loading.value = true
  try {
    const res = await $fetch<ImportPreviewResponse | ImportInvalidResponse>(
      '/api/admin/import/validate',
      { method: 'POST', body: formOf(file.value) }
    )
    if (res.ok) preview.value = res.rows
    else rowErrors.value = res.errors
  } catch (e) {
    errorMessage.value = messageOf(e, 'ตรวจไฟล์ไม่สำเร็จ')
  } finally {
    loading.value = false
  }
}

async function commit() {
  if (!file.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    const res = await $fetch<ImportCommitResponse>('/api/admin/import/commit', {
      method: 'POST',
      body: formOf(file.value)
    })
    preview.value = []
    created.value = res.created
    file.value = null
  } catch (e) {
    // 422 = ฐานข้อมูลเปลี่ยนระหว่างรอยืนยัน มีแถวผิดขึ้นมาใหม่ (ยังไม่ได้บันทึกอะไร)
    const errors = (e as { data?: { data?: { errors?: ImportRowError[] } } })?.data?.data?.errors
    if (errors) {
      preview.value = []
      rowErrors.value = errors
    }
    errorMessage.value = messageOf(e, 'นำเข้าไม่สำเร็จ')
  } finally {
    loading.value = false
  }
}

const rowColumns = [
  { accessorKey: 'row', header: 'แถวที่' },
  { accessorKey: 'message', header: 'เหตุผล' }
]
const previewColumns = [
  { accessorKey: 'email', header: 'อีเมล' },
  { accessorKey: 'name', header: 'ชื่อ' },
  { accessorKey: 'studentCode', header: 'รหัสนักศึกษา' },
  { accessorKey: 'cohort', header: 'รุ่น' }
]
const createdColumns = [...previewColumns, { accessorKey: 'password', header: 'รหัสผ่านเริ่มต้น' }]
</script>

<template>
  <UContainer class="max-w-4xl px-4 py-6">
    <h1 class="mb-2 text-3xl font-extrabold tracking-tight">นำเข้ารายชื่อนักศึกษา</h1>
    <p class="mb-6 text-sm text-muted">
      ไฟล์ CSV แบบ UTF-8 หัวตาราง <code>email,name,student_code,cohort</code> ไม่เกิน 200 แถว / 100 KB
      ถ้ามีแถวผิดแม้แถวเดียวจะไม่บันทึกเลย (ตัวอย่าง: docs/samples/students.csv)
    </p>

    <UAlert
      v-if="errorMessage"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="errorMessage"
      role="alert"
    />

    <div v-if="!created.length" class="mb-6 flex flex-wrap items-center gap-3">
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="เลือกไฟล์ CSV"
        class="min-h-11 text-sm"
        @change="onPick"
      />
      <UButton
        label="ตรวจไฟล์"
        :disabled="!file"
        :loading="loading && !preview.length"
        class="min-h-11 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85"
        @click="validate"
      />
    </div>

    <section v-if="rowErrors.length" aria-label="แถวที่ไม่ผ่าน">
      <UAlert
        class="mb-3"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="`พบ ${rowErrors.length} แถวที่ไม่ผ่าน ยังไม่ได้บันทึกอะไร`"
        description="แก้ไฟล์แล้วเลือกไฟล์ใหม่เพื่อตรวจอีกครั้ง"
      />
      <UTable :data="rowErrors" :columns="rowColumns" />
    </section>

    <section v-if="preview.length" aria-label="ตัวอย่างก่อนยืนยัน">
      <p class="mb-3 font-bold">ผ่านทุกแถว {{ preview.length }} คน ตรวจรายชื่อแล้วกดยืนยัน</p>
      <UTable :data="preview" :columns="previewColumns" />
      <UButton
        label="ยืนยันนำเข้า"
        :loading="loading"
        class="mt-4 min-h-12 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85"
        @click="commit"
      />
    </section>

    <section v-if="created.length" aria-label="ผลการนำเข้า">
      <UAlert
        class="mb-3"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="`สร้างบัญชี ${created.length} คนแล้ว`"
        description="รหัสผ่านเริ่มต้นแสดงครั้งเดียวเท่านั้น ส่งให้นักศึกษาแต่ละคนก่อนปิดหน้านี้ ระบบจะบังคับเปลี่ยนรหัสตอนล็อกอินครั้งแรก"
      />
      <UTable :data="created" :columns="createdColumns" />
    </section>
  </UContainer>
</template>
