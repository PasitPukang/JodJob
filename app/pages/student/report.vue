<script setup lang="ts">
import type { ReportResponse } from '#shared/schemas/report'
import { REPORT_TEXT_MAX } from '#shared/schemas/report'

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

const dateFmt = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' })
const fmt = (d: string) => dateFmt.format(new Date(`${d}T12:00:00+07:00`))
const statusLabel: Record<string, string> = {
  draft: 'ฉบับร่าง',
  submitted: 'ส่งแล้ว',
  revise: 'ต้องแก้ไข',
  approved: 'อนุมัติแล้ว'
}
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
      <p class="mb-4 text-sm text-muted">
        ฉบับที่ {{ report.version }} · {{ statusLabel[report.status] }}
      </p>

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
        <p v-if="!report.editable" class="text-sm text-muted">เล่มนี้ส่งแล้ว แก้ไขไม่ได้</p>
        <div v-else class="flex items-center gap-3">
          <UButton type="submit" label="บันทึก" class="min-h-11" :loading="busy" />
          <span v-if="saved" class="text-sm text-success" role="status">บันทึกแล้ว</span>
        </div>
      </form>

      <h2 class="mb-3 text-xl font-bold">ตัวอย่างเล่ม</h2>
      <article class="space-y-8 border border-default p-4 sm:p-6">
        <section class="space-y-1 text-center">
          <p v-if="report.cover.facultyName">{{ report.cover.facultyName }}</p>
          <p v-if="report.cover.departmentName">{{ report.cover.departmentName }}</p>
          <h3 class="py-3 text-2xl font-bold">รายงานการฝึกงาน</h3>
          <p class="font-bold">{{ report.cover.studentName }} ({{ report.cover.studentCode }})</p>
          <p v-if="report.cover.position">ตำแหน่ง {{ report.cover.position }}</p>
          <p v-if="report.cover.company">
            {{ report.cover.company.name }}
            <span v-if="report.cover.company.address" class="block text-sm text-muted">
              {{ report.cover.company.address }}
            </span>
          </p>
          <p v-if="report.cover.advisorName">อาจารย์ที่ปรึกษา {{ report.cover.advisorName }}</p>
          <p class="text-sm text-muted">
            {{ report.cover.cohortName }} · {{ fmt(report.cover.startDate) }} -
            {{ fmt(report.cover.endDate) }}
          </p>
        </section>

        <section>
          <h3 class="mb-2 font-bold">กิตติกรรมประกาศ</h3>
          <p v-if="report.acknowledgement" class="whitespace-pre-wrap">
            {{ report.acknowledgement }}
          </p>
          <p v-else class="text-muted">ยังไม่ได้กรอก</p>
        </section>

        <section>
          <h3 class="mb-2 font-bold">งานที่ทำรายสัปดาห์</h3>
          <p class="mb-2 text-sm text-muted">
            รวม {{ report.totalHours }} ชั่วโมง จาก {{ report.totalLogs }} บันทึก
          </p>
          <p v-if="!report.weeks.length" class="text-muted">ยังไม่มีบันทึก</p>
          <div v-for="w in report.weeks" :key="w.weekStart" class="mb-4">
            <h4 class="font-bold">
              สัปดาห์ที่ {{ w.weekNumber }} ({{ fmt(w.weekStart) }} - {{ fmt(w.weekEnd) }}) ·
              {{ w.totalHours }} ชม.
            </h4>
            <ul class="mt-1 list-disc space-y-1 pl-5">
              <li v-for="e in w.entries" :key="e.workDate">
                <span class="text-sm text-muted">{{ fmt(e.workDate) }}</span> {{ e.did }}
              </li>
            </ul>
          </div>
        </section>

        <section>
          <h3 class="mb-2 font-bold">ทักษะที่ได้</h3>
          <p v-if="!report.skills.length" class="text-muted">ยังไม่มีแท็กทักษะ</p>
          <ul v-else class="flex flex-wrap gap-2">
            <li
              v-for="s in report.skills"
              :key="s.tag"
              class="border border-default px-2 py-1 text-sm"
            >
              {{ s.tag }} · {{ s.hours }} ชม.
            </li>
          </ul>
        </section>

        <section>
          <h3 class="mb-2 font-bold">บทสรุป</h3>
          <p v-if="report.conclusion" class="whitespace-pre-wrap">{{ report.conclusion }}</p>
          <p v-else class="text-muted">ยังไม่ได้กรอก</p>
        </section>

        <section>
          <h3 class="mb-2 font-bold">ภาคผนวก (งานเด่น)</h3>
          <p v-if="!report.appendix.length" class="text-muted">
            ยังไม่มีงานเด่น ติดดาวบันทึกที่หน้าสรุปงานพรีเซ็น
          </p>
          <div v-for="h in report.appendix" :key="h.workDate" class="mb-4">
            <p class="font-bold">{{ fmt(h.workDate) }}</p>
            <p>{{ h.did }}</p>
            <div v-if="h.images.length" class="mt-2 flex flex-wrap gap-2">
              <img
                v-for="img in h.images"
                :key="img.id"
                :src="img.url"
                :alt="`รูปงานวันที่ ${fmt(h.workDate)}`"
                class="max-h-48 max-w-full border border-default"
              />
            </div>
          </div>
        </section>
      </article>
    </template>
  </UContainer>
</template>
