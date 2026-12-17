<script setup lang="ts">
import type { ReportResponse } from '#shared/schemas/report'
import { REPORT_STATUS_LABEL, REPORT_TEXT_MAX } from '#shared/schemas/report'

useHead({ title: 'รูปเล่มรายงาน | JodJob' })

const { data, error, refresh } = await useFetch<ReportResponse>('/api/me/report')

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } })?.data?.message ?? fallback
}
const loadError = computed(() => (error.value ? messageOf(error.value, 'โหลดเล่มไม่สำเร็จ') : ''))
const report = computed(() => data.value?.report ?? null)

const acknowledgement = ref('')
const conclusion = ref('')
watch(
  report,
  (r, prev) => {
    // ตั้งค่าในฟอร์มตอนโหลดครั้งแรกหรือเปลี่ยนเล่มเท่านั้น ไม่ทับสิ่งที่กำลังพิมพ์หลังบันทึก
    if (r && r.id !== prev?.id) {
      acknowledgement.value = r.acknowledgement
      conclusion.value = r.conclusion
    }
  },
  { immediate: true }
)

const busy = ref(false)
const actionError = ref('')
const saved = ref(false)

async function create() {
  busy.value = true
  actionError.value = ''
  try {
    await $fetch('/api/me/report', { method: 'POST' })
    await refresh()
  } catch (e) {
    actionError.value = messageOf(e, 'สร้างเล่มไม่สำเร็จ')
  } finally {
    busy.value = false
  }
}

async function save() {
  busy.value = true
  actionError.value = ''
  saved.value = false
  try {
    await $fetch('/api/me/report', {
      method: 'PUT',
      body: { acknowledgement: acknowledgement.value, conclusion: conclusion.value }
    })
    await refresh()
    saved.value = true
  } catch (e) {
    actionError.value = messageOf(e, 'บันทึกไม่สำเร็จ')
  } finally {
    busy.value = false
  }
}

// PDF ใช้ $fetch (ไม่ใช่ลิงก์ตรง) เพื่อแสดงข้อความ error เช่น 503 เมื่อระบบแปลง PDF ยังไม่พร้อม
const pdfBusy = ref(false)
async function downloadPdf() {
  pdfBusy.value = true
  actionError.value = ''
  try {
    const blob = await $fetch<Blob>('/api/me/report/export.pdf', { responseType: 'blob' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `report-v${report.value?.version ?? 1}.pdf`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch (e) {
    // responseType blob ทำให้ body ของ error เป็น Blob ต้องอ่านเป็น JSON เอง
    const body = (e as { data?: unknown })?.data
    let message = 'ดาวน์โหลด PDF ไม่สำเร็จ'
    if (body instanceof Blob) {
      message = await body
        .text()
        .then((t) => (JSON.parse(t) as { message?: string }).message ?? message)
        .catch(() => message)
    }
    actionError.value = message
  } finally {
    pdfBusy.value = false
  }
}

// RPT-3 ส่งเล่ม: ถ้ามีข้อความที่ยังไม่ได้บันทึก บันทึกก่อนแล้วค่อยส่ง (ไม่ให้งานที่พิมพ์หาย)
const dirty = computed(
  () =>
    !!report.value &&
    (acknowledgement.value !== report.value.acknowledgement ||
      conclusion.value !== report.value.conclusion)
)
async function submit() {
  if (!confirm('ส่งเล่มให้อาจารย์ตรวจ? ส่งแล้วจะแก้ไขไม่ได้จนกว่าอาจารย์ส่งกลับ')) return
  busy.value = true
  actionError.value = ''
  saved.value = false
  try {
    if (dirty.value) {
      await $fetch('/api/me/report', {
        method: 'PUT',
        body: { acknowledgement: acknowledgement.value, conclusion: conclusion.value }
      })
    }
    await $fetch('/api/me/report/submit', { method: 'POST' })
  } catch (e) {
    actionError.value = messageOf(e, 'ส่งเล่มไม่สำเร็จ')
  } finally {
    await refresh()
    busy.value = false
  }
}

const statusColor = {
  draft: 'neutral',
  submitted: 'info',
  revise: 'warning',
  approved: 'success'
} as const
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <UButton
      to="/student"
      label="กลับหน้าหลัก"
      icon="i-lucide-arrow-left"
      variant="link"
      class="mb-1 px-0"
    />
    <h1 class="mb-4 text-3xl font-extrabold tracking-tight">รูปเล่มรายงาน</h1>

    <UAlert
      v-if="loadError || actionError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="actionError || loadError"
      role="alert"
    />

    <template v-if="data && !report">
      <p class="mb-4 text-muted">ยังไม่มีเล่ม กดสร้างเพื่อดึงข้อมูลจากบันทึกของคุณ</p>
      <UButton label="สร้างเล่ม" size="xl" class="min-h-12" :loading="busy" @click="create" />
    </template>

    <template v-if="report">
      <div class="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>ฉบับที่ {{ report.version }}</span>
        <UBadge
          :label="REPORT_STATUS_LABEL[report.status]"
          :color="statusColor[report.status]"
          variant="subtle"
          size="lg"
        />
      </div>

      <UAlert
        v-if="report.latestReview && report.status !== 'submitted'"
        class="mb-5"
        :color="report.status === 'revise' ? 'warning' : 'success'"
        variant="subtle"
        :icon="
          report.status === 'revise' ? 'i-lucide-message-square-warning' : 'i-lucide-badge-check'
        "
        :title="
          report.status === 'revise'
            ? `อาจารย์${report.latestReview.reviewerName}ส่งกลับให้แก้`
            : `อาจารย์${report.latestReview.reviewerName}อนุมัติแล้ว`
        "
      >
        <template v-if="report.latestReview.comment" #description>
          <p class="whitespace-pre-wrap">{{ report.latestReview.comment }}</p>
        </template>
      </UAlert>

      <form class="mb-8 space-y-4" @submit.prevent="save">
        <UFormField label="กิตติกรรมประกาศ" :hint="`${acknowledgement.length}/${REPORT_TEXT_MAX}`">
          <UTextarea
            v-model="acknowledgement"
            :rows="6"
            :maxlength="REPORT_TEXT_MAX"
            :disabled="!report.editable"
            class="w-full"
          />
        </UFormField>
        <UFormField label="บทสรุป" :hint="`${conclusion.length}/${REPORT_TEXT_MAX}`">
          <UTextarea
            v-model="conclusion"
            :rows="6"
            :maxlength="REPORT_TEXT_MAX"
            :disabled="!report.editable"
            class="w-full"
          />
        </UFormField>
        <p v-if="report.status === 'submitted'" class="text-sm text-muted">
          ส่งแล้ว รออาจารย์ตรวจ แก้ไขไม่ได้ระหว่างนี้
        </p>
        <p v-else-if="report.status === 'approved'" class="text-sm text-muted">
          เล่มนี้อนุมัติแล้ว แก้ไขไม่ได้
        </p>
        <div v-else class="flex flex-wrap items-center gap-3">
          <UButton type="submit" label="บันทึก" variant="outline" class="min-h-11" :loading="busy" />
          <UButton
            :label="report.status === 'revise' ? 'ส่งเล่มที่แก้แล้ว' : 'ส่งเล่มให้อาจารย์ตรวจ'"
            icon="i-lucide-send"
            class="min-h-11"
            :loading="busy"
            @click="submit"
          />
          <span v-if="saved" class="text-sm text-success" role="status">บันทึกแล้ว</span>
        </div>
      </form>

      <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
        <h2 class="text-xl font-bold">ตัวอย่างเล่ม</h2>
        <div class="flex flex-wrap gap-2">
          <UButton
            to="/api/me/report/export.docx"
            external
            download
            label="ดาวน์โหลด Word"
            icon="i-lucide-file-text"
            variant="outline"
            class="min-h-11"
          />
          <div>
            <UButton
              label="ดาวน์โหลด PDF"
              icon="i-lucide-file-down"
              variant="outline"
              class="min-h-11"
              :loading="pdfBusy"
              @click="downloadPdf"
            />
            <p class="mt-1 text-xs text-muted">PDF อาจใช้เวลาสร้างสักครู่</p>
          </div>
        </div>
      </div>
      <ReportPreview :report="report" />
    </template>
  </UContainer>
</template>
