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
  <div class="mx-auto max-w-5xl px-4 py-8">
    <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <h1 class="text-4xl font-normal text-ink">ปฏิทินบันทึก</h1>
      <UButton
        to="/student/today"
        label="เขียนบันทึกวันนี้"
        icon="i-lucide-pencil-line"
        size="xl"
        class="btn-primary min-h-12"
      />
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

    <div v-if="data" class="grid gap-6 md:grid-cols-[minmax(0,1fr)_16rem]">
      <section class="surface p-4 sm:p-6" aria-labelledby="month-heading">
        <div class="mb-4 flex items-center justify-between">
          <UButton
            icon="i-lucide-chevron-left"
            variant="ghost"
            color="neutral"
            size="xl"
            class="size-11 justify-center rounded-full"
            aria-label="เดือนก่อน"
            @click="shiftMonth(-1)"
          />
          <h2 id="month-heading" class="text-xl font-medium text-ink" aria-live="polite">
            {{ monthLabel }}
          </h2>
          <UButton
            icon="i-lucide-chevron-right"
            variant="ghost"
            color="neutral"
            size="xl"
            class="size-11 justify-center rounded-full"
            aria-label="เดือนถัดไป"
            @click="shiftMonth(1)"
          />
        </div>

        <ol :key="month" class="grid grid-cols-7 gap-1.5 text-center" role="list">
          <li v-for="w in weekdays" :key="w" class="pb-2 text-sm text-ink-2" aria-hidden="true">
            {{ w }}
          </li>
          <li
            v-for="(c, i) in cells"
            :key="c?.date ?? `blank-${i}`"
            class="cal-cell h-16"
            :style="{ '--i': i }"
          >
            <button
              v-if="c"
              type="button"
              :disabled="c.state !== 'logged'"
              :aria-pressed="selected === c.date"
              class="group flex h-full w-full flex-col items-center justify-start gap-0.5 pt-1 text-sm tabular-nums enabled:cursor-pointer"
              :aria-label="`${c.day} ${stateLabel[c.state]}${c.hours !== undefined ? ` ${c.hours} ชั่วโมง` : ''}${unread.has(c.date) ? ' มีคอมเมนต์ใหม่' : ''}`"
              @click="selected = c.date"
            >
              <span
                class="relative grid size-9 place-items-center rounded-full sm:size-10"
                :class="{
                  'bg-mint text-ink': c.state === 'logged',
                  'bg-rose font-medium text-missing': c.state === 'missing',
                  'text-ink-2': c.state === 'none',
                  'ring-2 ring-ink': c.date === today || selected === c.date,
                  'group-enabled:group-hover:ring-2 group-enabled:group-hover:ring-signal':
                    c.date !== today && selected !== c.date
                }"
              >
                {{ c.day }}
                <span
                  v-if="unread.has(c.date)"
                  class="absolute -top-0.5 -left-0.5 size-2.5 rounded-full bg-missing"
                  aria-hidden="true"
                />
                <UIcon
                  v-if="
                    c.state === 'logged' &&
                    limits &&
                    isLocked(c.date, null, limits.logLockDays, today)
                  "
                  name="i-lucide-lock"
                  class="absolute -top-0.5 -right-0.5 size-3 text-ink-2"
                  aria-hidden="true"
                />
              </span>
              <span v-if="c.hours !== undefined" class="text-xs text-ink-2">{{ c.hours }} ชม.</span>
            </button>
          </li>
        </ol>

        <section v-if="selected" class="surface mt-6 p-5">
          <p class="mb-2 font-medium text-ink">บันทึกวันที่ {{ selected }}</p>
          <CommentThread
            :key="selected"
            :endpoint="`/api/logs/${selected}/comments`"
            @seen="markSeen(selected)"
          />
        </section>

        <p class="mt-4 flex flex-wrap gap-4 text-sm text-ink-2">
          <span class="inline-flex items-center gap-1.5">
            <span class="inline-block size-3 rounded-full bg-rose" />ยังไม่เขียน
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="inline-block size-3 rounded-full bg-mint" />เขียนแล้ว
          </span>
          <span class="inline-flex items-center gap-1.5">
            <UIcon name="i-lucide-lock" class="size-3" aria-hidden="true" />ล็อกแล้ว
          </span>
        </p>
      </section>

      <dl class="grid grid-cols-2 gap-3 self-start md:grid-cols-1">
        <div class="rounded-[var(--radius-card)] bg-mint p-5">
          <dt class="text-sm text-ink-2">ชั่วโมงสะสม</dt>
          <dd class="mt-2 text-4xl font-normal text-ink tabular-nums">{{ data.totalHours }}</dd>
        </div>
        <div
          class="rounded-[var(--radius-card)] p-5"
          :class="data.missing.length ? 'bg-rose' : 'bg-paper-2'"
        >
          <dt class="text-sm text-ink-2">วันที่ยังไม่เขียน</dt>
          <dd
            class="mt-2 text-4xl font-normal tabular-nums"
            :class="data.missing.length ? 'text-missing' : 'text-ink'"
          >
            {{ data.missing.length }}
            <span class="block text-sm text-ink-2">จาก {{ data.workdays }} วันทำงาน</span>
          </dd>
        </div>
      </dl>
    </div>
  </div>
</template>
