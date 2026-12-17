<script setup lang="ts">
import type { AdvisorReportQueueResponse } from '#shared/schemas/report'

useHead({ title: 'ตรวจเล่มรายงาน | JodJob' })

const { data, error } = await useFetch<AdvisorReportQueueResponse>('/api/advisor/reports')
const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลดคิวตรวจไม่สำเร็จ')
    : ''
)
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
      to="/advisor"
      label="กลับรายชื่อ"
      icon="i-lucide-arrow-left"
      variant="link"
      class="mb-1 px-0"
    />
    <h1 class="mb-4 text-3xl font-extrabold tracking-tight">ตรวจเล่มรายงาน</h1>

    <UAlert
      v-if="loadError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <p v-else-if="data && !data.reports.length" class="text-muted">ยังไม่มีเล่มที่รอตรวจ</p>

    <ul v-else-if="data" class="divide-y divide-default border-y border-default">
      <li v-for="r in data.reports" :key="r.id">
        <NuxtLink
          :to="`/advisor/reports/${r.id}`"
          class="flex min-h-16 items-center gap-4 px-2 py-3 hover:bg-elevated"
        >
          <div class="min-w-0 flex-1">
            <p class="truncate font-bold">{{ r.studentName }}</p>
            <p class="text-sm text-muted">
              {{ r.studentCode }} · ฉบับที่ {{ r.version }} · ส่งเมื่อ {{ fmt(r.submittedAt) }}
            </p>
          </div>
          <UBadge label="ส่งแล้วรอตรวจ" color="info" variant="subtle" class="shrink-0" />
          <UIcon
            name="i-lucide-chevron-right"
            class="size-5 shrink-0 text-muted"
            aria-hidden="true"
          />
        </NuxtLink>
      </li>
    </ul>
  </UContainer>
</template>
