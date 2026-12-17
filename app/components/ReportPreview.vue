<script setup lang="ts">
import type { ReportBook } from '#shared/schemas/report'
import { formatThaiDate as fmt } from '#shared/schemas/report'

// ตัวอย่างเล่ม (RPT-1) ใช้ร่วมกันทั้งหน้านักศึกษาและหน้าอาจารย์ตรวจเล่ม (RPT-3)
defineProps<{ report: ReportBook }>()
</script>

<template>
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
        <li v-for="s in report.skills" :key="s.tag" class="border border-default px-2 py-1 text-sm">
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
      <p v-if="!report.appendix.length" class="text-muted">ยังไม่มีงานเด่น ติดดาวบันทึกที่หน้าสรุปงานพรีเซ็น</p>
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
