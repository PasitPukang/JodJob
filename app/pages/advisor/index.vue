<script setup lang="ts">
import type { AdvisorStudentsResponse } from '#shared/schemas/advisor'

useHead({ title: 'นักศึกษาที่ดูแล | JodJob' })

const { data, error } = await useFetch<AdvisorStudentsResponse>('/api/advisor/students')
// นักศึกษาที่มีคอมเมนต์ใหม่ (จุดแจ้งเตือน ADV-2)
const { data: unreadData } = useFetch<{ studentIds: string[] }>('/api/advisor/comments-unread', {
  server: false
})
const unread = computed(() => new Set(unreadData.value?.studentIds ?? []))
const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลดรายชื่อไม่สำเร็จ')
    : ''
)
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-3xl font-extrabold tracking-tight">นักศึกษาที่ดูแล</h1>
      <div class="flex flex-wrap gap-2">
        <UButton
          to="/advisor/reports"
          label="ตรวจเล่ม"
          icon="i-lucide-book-check"
          color="neutral"
          variant="outline"
          class="min-h-11"
        />
        <UButton
          to="/advisor/slots"
          label="รอบพรีเซ็น"
          color="neutral"
          variant="outline"
          class="min-h-11"
        />
      </div>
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

    <p v-else-if="data && !data.students.length" class="text-muted">ยังไม่มีนักศึกษาที่อยู่ในความดูแล</p>

    <ul v-else-if="data" class="divide-y divide-default border-y border-default">
      <li v-for="s in data.students" :key="s.id">
        <NuxtLink
          :to="`/advisor/students/${s.id}`"
          class="flex min-h-16 items-center gap-4 px-2 py-3 hover:bg-elevated"
        >
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-2 font-bold">
              <span class="truncate">{{ s.name }}</span>
              <UBadge
                v-if="unread.has(s.id)"
                label="คอมเมนต์ใหม่"
                color="error"
                variant="solid"
                size="sm"
              />
            </p>
            <p class="text-sm text-muted">
              {{ s.studentCode }} · บันทึกล่าสุด {{ s.lastLogDate ?? 'ยังไม่เคยเขียน' }}
            </p>
          </div>
          <dl class="flex shrink-0 gap-5 text-right">
            <div>
              <dt class="text-xs text-muted">วันขาด</dt>
              <dd class="text-2xl font-extrabold" :class="{ 'text-error': s.missingDays }">
                {{ s.missingDays }}
              </dd>
            </div>
            <div>
              <dt class="text-xs text-muted">ชั่วโมงสะสม</dt>
              <dd class="text-2xl font-extrabold">{{ s.totalHours }}</dd>
            </div>
          </dl>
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
