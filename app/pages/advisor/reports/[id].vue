<script setup lang="ts">
import type { AdvisorReportDetail, ReportDecision } from '#shared/schemas/report'
import { REPORT_COMMENT_MAX, REPORT_STATUS_LABEL } from '#shared/schemas/report'

const route = useRoute()
const id = computed(() => String(route.params.id))

const { data, error, refresh } = await useFetch<AdvisorReportDetail>(
  () => `/api/advisor/reports/${id.value}`
)
useHead({
  title: computed(() => `เล่มของ ${data.value?.report.cover.studentName ?? 'นักศึกษา'} | JodJob`)
})

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } } | null)?.data?.message ?? fallback
}
const loadError = computed(() => (error.value ? messageOf(error.value, 'โหลดเล่มไม่สำเร็จ') : ''))

const comment = ref('')
const busy = ref<ReportDecision | null>(null)
const actionError = ref('')

async function review(decision: ReportDecision) {
  if (decision === 'revise' && !comment.value.trim()) {
    actionError.value = 'กรุณาเขียนคอมเมนต์ว่าต้องแก้อะไร'
    return
  }
  if (decision === 'approved' && !confirm('อนุมัติเล่มนี้? อนุมัติแล้วนักศึกษาแก้ไขไม่ได้อีก')) return
  busy.value = decision
  actionError.value = ''
  try {
    data.value = await $fetch<AdvisorReportDetail>(`/api/advisor/reports/${id.value}/review`, {
      method: 'POST',
      body: { decision, comment: comment.value }
    })
    comment.value = ''
  } catch (e) {
    actionError.value = messageOf(e, 'บันทึกผลตรวจไม่สำเร็จ')
    // 409 = สถานะเปลี่ยนไปแล้ว (เช่นอีกแท็บตรวจไปแล้ว) โหลดใหม่เพื่อซ่อนปุ่มที่ใช้ไม่ได้
    if ((e as { statusCode?: number })?.statusCode === 409) await refresh()
  } finally {
    busy.value = null
  }
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Bangkok'
  })
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <UButton
      to="/advisor/reports"
      label="กลับคิวตรวจ"
      icon="i-lucide-arrow-left"
      variant="link"
      class="mb-1 px-0"
    />

    <UAlert
      v-if="loadError"
      class="my-4"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <template v-if="data">
      <h1 class="text-3xl font-extrabold tracking-tight">{{ data.report.cover.studentName }}</h1>
      <div class="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>{{ data.report.cover.studentCode }} · ฉบับที่ {{ data.report.version }}</span>
        <UBadge :label="REPORT_STATUS_LABEL[data.report.status]" variant="subtle" size="lg" />
      </div>

      <section
        v-if="data.report.status === 'submitted'"
        class="surface mb-6 space-y-3 p-4"
        aria-labelledby="review-title"
      >
        <h2 id="review-title" class="text-xl font-bold">ผลการตรวจ</h2>
        <UFormField
          label="คอมเมนต์ถึงนักศึกษา"
          :hint="`${comment.length}/${REPORT_COMMENT_MAX}`"
          help="ต้องเขียนเมื่อส่งกลับให้แก้"
        >
          <UTextarea v-model="comment" :rows="4" :maxlength="REPORT_COMMENT_MAX" class="w-full" />
        </UFormField>
        <UAlert
          v-if="actionError"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="actionError"
          role="alert"
        />
        <div class="flex flex-wrap gap-2">
          <UButton
            label="ส่งกลับให้แก้"
            icon="i-lucide-undo-2"
            color="warning"
            variant="outline"
            class="min-h-11"
            :loading="busy === 'revise'"
            :disabled="!!busy"
            @click="review('revise')"
          />
          <UButton
            label="อนุมัติ"
            icon="i-lucide-badge-check"
            color="success"
            class="min-h-11"
            :loading="busy === 'approved'"
            :disabled="!!busy"
            @click="review('approved')"
          />
        </div>
      </section>

      <section v-if="data.reviews.length" class="mb-6">
        <h2 class="mb-2 text-xl font-bold">ประวัติการตรวจ</h2>
        <ul class="divide-y divide-default border-y border-default">
          <li v-for="r in data.reviews" :key="r.id" class="py-3">
            <p class="text-sm">
              <span class="font-bold">{{ REPORT_STATUS_LABEL[r.decision] }}</span>
              <span class="text-muted"> · {{ r.reviewerName }} · {{ fmt(r.createdAt) }}</span>
            </p>
            <p v-if="r.comment" class="mt-1 whitespace-pre-wrap">{{ r.comment }}</p>
          </li>
        </ul>
      </section>

      <h2 class="mb-3 text-xl font-bold">ตัวอย่างเล่ม</h2>
      <ReportPreview :report="data.report" />
    </template>
  </UContainer>
</template>
