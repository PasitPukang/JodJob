<script setup lang="ts">
import { isLocked, todayInBangkok, type LogSummary } from '#shared/schemas/log'

useHead({ title: 'ปฏิทินบันทึก | JodJob' })

const today = todayInBangkok()
const { data, error } = await useFetch<LogSummary>('/api/me/summary')
// จำนวนวันก่อนล็อกจากค่าตั้ง (SYS-2) ไว้แสดงไอคอนล็อก ด่านจริงอยู่ที่ server
const { data: limits } = await useFetch('/api/me/settings')
const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลดปฏิทินไม่สำเร็จ')
    : ''
)

// เดือนที่แสดง เริ่มที่เดือนปัจจุบันตามเวลาไทย
const month = ref(today.slice(0, 7))
const monthLabel = computed(() =>
  new Intl.DateTimeFormat('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month.value}-01T00:00:00Z`)
  )
)
function shiftMonth(by: number) {
  const d = new Date(`${month.value}-01T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + by)
  month.value = d.toISOString().slice(0, 7)
}

const hoursByDate = computed(() => new Map(data.value?.logged.map((l) => [l.date, l.hours]) ?? []))
const missing = computed(() => new Set(data.value?.missing ?? []))

// ช่องในตาราง เริ่มสัปดาห์วันจันทร์ ช่องว่างหน้าวันที่ 1 เป็น null
const cells = computed(() => {
  const first = new Date(`${month.value}-01T00:00:00Z`)
  const lead = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  return [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => {
      const date = `${month.value}-${String(i + 1).padStart(2, '0')}`
      const hours = hoursByDate.value.get(date)
      const state: keyof typeof stateLabel =
        hours !== undefined ? 'logged' : missing.value.has(date) ? 'missing' : 'none'
      return { date, day: i + 1, hours, state }
    })
  ]
})

const stateLabel = { logged: 'เขียนแล้ว', missing: 'ยังไม่เขียน', none: '' } as const
const weekdays = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.']

// ADV-2: กดวันที่เขียนแล้วเพื่อเปิดเธรดคอมเมนต์ของวันนั้น
const selected = ref<string | null>(null)
// วันที่มีคอมเมนต์ใหม่ (จุดแจ้งเตือน) เปิดเธรดแล้วเอาออก
const { data: unreadData } = useFetch<{ dates: string[] }>('/api/me/comments-unread', {
  server: false
})
const unread = computed(() => new Set(unreadData.value?.dates ?? []))
function markSeen(date: string) {
  if (unreadData.value) unreadData.value.dates = unreadData.value.dates.filter((d) => d !== date)
}
</script>

<template>
  <UContainer class="max-w-xl px-4 py-6">
    <h1 class="mb-4 text-3xl font-extrabold tracking-tight">ปฏิทินบันทึก</h1>

    <UAlert
      v-if="loadError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <template v-if="data">
      <dl class="mb-6 grid grid-cols-2 gap-3">
        <div class="bg-elevated p-4">
          <dt class="text-sm text-muted">ชั่วโมงสะสม</dt>
          <dd class="text-3xl font-extrabold">{{ data.totalHours }}</dd>
        </div>
        <div class="p-4" :class="data.missing.length ? 'bg-error/10' : 'bg-elevated'">
          <dt class="text-sm text-muted">วันที่ยังไม่เขียน</dt>
          <dd class="text-3xl font-extrabold" :class="{ 'text-error': data.missing.length }">
            {{ data.missing.length }}
            <span class="text-base font-normal text-muted">จาก {{ data.workdays }} วันทำงาน</span>
          </dd>
        </div>
      </dl>

      <div class="mb-3 flex items-center justify-between">
        <UButton
          icon="i-lucide-chevron-left"
          variant="ghost"
          size="xl"
          aria-label="เดือนก่อน"
          @click="shiftMonth(-1)"
        />
        <h2 class="text-lg font-bold" aria-live="polite">{{ monthLabel }}</h2>
        <UButton
          icon="i-lucide-chevron-right"
          variant="ghost"
          size="xl"
          aria-label="เดือนถัดไป"
          @click="shiftMonth(1)"
        />
      </div>

      <ol class="grid grid-cols-7 gap-1 text-center" role="list">
        <li v-for="w in weekdays" :key="w" class="pb-1 text-xs text-muted" aria-hidden="true">
          {{ w }}
        </li>
        <li v-for="(c, i) in cells" :key="c?.date ?? `blank-${i}`" class="aspect-square">
          <button
            v-if="c"
            type="button"
            :disabled="c.state !== 'logged'"
            :aria-pressed="selected === c.date"
            class="flex h-full w-full flex-col items-center justify-center text-sm enabled:cursor-pointer enabled:hover:ring-2 enabled:hover:ring-inset"
            :class="{
              'bg-success/15': c.state === 'logged',
              'bg-error text-inverted font-bold': c.state === 'missing',
              'text-muted': c.state === 'none',
              'ring-2 ring-inset ring-default': c.date === today || selected === c.date
            }"
            :aria-label="`${c.day} ${stateLabel[c.state]}${c.hours !== undefined ? ` ${c.hours} ชั่วโมง` : ''}${unread.has(c.date) ? ' มีคอมเมนต์ใหม่' : ''}`"
            @click="selected = c.date"
          >
            <span class="relative">
              {{ c.day }}
              <span
                v-if="unread.has(c.date)"
                class="absolute -top-1 -right-2 size-2 rounded-full bg-error"
                aria-hidden="true"
              />
            </span>
            <span v-if="c.hours !== undefined" class="text-xs">{{ c.hours }} ชม.</span>
            <UIcon
              v-if="
                c.state === 'logged' && limits && isLocked(c.date, null, limits.logLockDays, today)
              "
              name="i-lucide-lock"
              class="size-3 text-muted"
              aria-hidden="true"
            />
          </button>
        </li>
      </ol>

      <section v-if="selected" class="mt-6 border border-default p-4">
        <p class="mb-2 font-bold">บันทึกวันที่ {{ selected }}</p>
        <CommentThread
          :key="selected"
          :endpoint="`/api/logs/${selected}/comments`"
          @seen="markSeen(selected)"
        />
      </section>

      <p class="mt-4 flex flex-wrap gap-4 text-sm text-muted">
        <span><span class="mr-1 inline-block size-3 bg-error align-middle" />ยังไม่เขียน</span>
        <span><span class="mr-1 inline-block size-3 bg-success/30 align-middle" />เขียนแล้ว</span>
      </p>

      <UButton
        to="/student/today"
        label="เขียนบันทึกวันนี้"
        block
        size="xl"
        class="mt-6 min-h-12 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85"
      />
    </template>
  </UContainer>
</template>
