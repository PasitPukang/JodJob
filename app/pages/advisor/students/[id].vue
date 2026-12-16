<script setup lang="ts">
import type { AdvisorStudentDetail } from '#shared/schemas/advisor'
import type { LogEntry, LogResponse } from '#shared/schemas/log'

const route = useRoute()
const id = computed(() => String(route.params.id))

const { data, error } = await useFetch<AdvisorStudentDetail>(
  () => `/api/advisor/students/${id.value}`
)
useHead({ title: computed(() => `${data.value?.student.name ?? 'นักศึกษา'} | JodJob`) })

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } } | null)?.data?.message ?? fallback
}
const loadError = computed(() => (error.value ? messageOf(error.value, 'โหลดข้อมูลไม่สำเร็จ') : ''))

// วันที่ที่เขียนแล้ว ใหม่สุดก่อน
const logged = computed(() => [...(data.value?.summary.logged ?? [])].reverse())

const selected = ref<string | null>(null)
// วันที่มีคอมเมนต์ใหม่จากนักศึกษา (จุดแจ้งเตือน) เปิดเธรดแล้วเอาออก
const { data: unreadData } = useFetch<{ dates: string[] }>(
  () => `/api/advisor/students/${id.value}/comments-unread`,
  { server: false }
)
const unread = computed(() => new Set(unreadData.value?.dates ?? []))
function markSeen(date: string) {
  if (unreadData.value) unreadData.value.dates = unreadData.value.dates.filter((d) => d !== date)
}
const entry = ref<LogEntry | null>(null)
const entryError = ref('')
const loadingEntry = ref(false)

async function open(date: string) {
  selected.value = date
  entry.value = null
  entryError.value = ''
  loadingEntry.value = true
  try {
    const res = await $fetch<LogResponse>(`/api/advisor/students/${id.value}/logs/${date}`)
    // ถ้ากดวันอื่นระหว่างรอ ผลของวันเก่าต้องไม่ทับ
    if (selected.value === date) entry.value = res.entry
  } catch (e) {
    if (selected.value === date) entryError.value = messageOf(e, 'โหลดบันทึกไม่สำเร็จ')
  } finally {
    if (selected.value === date) loadingEntry.value = false
  }
}
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <UButton
      to="/advisor"
      label="กลับรายชื่อ"
      icon="i-lucide-arrow-left"
      variant="link"
      class="px-0"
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
      <h1 class="mt-2 text-3xl font-extrabold tracking-tight">{{ data.student.name }}</h1>
      <p class="mb-4 text-muted">{{ data.student.studentCode }}</p>

      <dl class="mb-6 grid grid-cols-2 gap-3">
        <div class="bg-elevated p-4">
          <dt class="text-sm text-muted">ชั่วโมงสะสม</dt>
          <dd class="text-3xl font-extrabold">{{ data.summary.totalHours }}</dd>
        </div>
        <div class="p-4" :class="data.summary.missing.length ? 'bg-error/10' : 'bg-elevated'">
          <dt class="text-sm text-muted">วันขาด</dt>
          <dd
            class="text-3xl font-extrabold"
            :class="{ 'text-error': data.summary.missing.length }"
          >
            {{ data.summary.missing.length }}
            <span class="text-base font-normal text-muted">
              จาก {{ data.summary.workdays }} วันทำงาน
            </span>
          </dd>
        </div>
      </dl>

      <h2 class="mb-2 text-lg font-bold">บันทึกรายวัน</h2>
      <p v-if="!logged.length" class="mb-4 text-muted">ยังไม่มีบันทึก</p>
      <ul v-else class="mb-6 flex flex-wrap gap-2">
        <li v-for="l in logged" :key="l.date">
          <UButton
            :label="`${l.date} · ${l.hours} ชม.${unread.has(l.date) ? ' · ใหม่' : ''}`"
            :color="unread.has(l.date) ? 'error' : 'neutral'"
            size="sm"
            :variant="selected === l.date ? 'solid' : 'outline'"
            class="rounded-none"
            :aria-pressed="selected === l.date"
            @click="open(l.date)"
          />
        </li>
      </ul>

      <section v-if="selected" class="mb-6 border border-default p-4" aria-live="polite">
        <h3 class="mb-2 font-bold">{{ selected }}</h3>
        <p v-if="loadingEntry" class="text-muted">กำลังโหลด…</p>
        <UAlert
          v-else-if="entryError"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="entryError"
          role="alert"
        />
        <p v-else-if="!entry" class="text-muted">ไม่มีบันทึกวันนี้</p>
        <dl v-else class="space-y-3">
          <div>
            <dt class="text-sm text-muted">ทำอะไร ({{ entry.hours }} ชม.)</dt>
            <dd class="whitespace-pre-wrap">{{ entry.did }}</dd>
          </div>
          <div v-if="entry.learned">
            <dt class="text-sm text-muted">ได้เรียนรู้</dt>
            <dd class="whitespace-pre-wrap">{{ entry.learned }}</dd>
          </div>
          <div v-if="entry.problem">
            <dt class="text-sm text-muted">ปัญหา</dt>
            <dd class="whitespace-pre-wrap">{{ entry.problem }}</dd>
          </div>
          <div v-if="entry.tags.length">
            <dt class="text-sm text-muted">แท็ก</dt>
            <dd class="flex flex-wrap gap-1">
              <UBadge
                v-for="t in entry.tags"
                :key="t"
                :label="t"
                color="neutral"
                variant="subtle"
              />
            </dd>
          </div>
          <div v-if="entry.attachments.length">
            <dt class="text-sm text-muted">ไฟล์แนบ</dt>
            <dd>
              <ul>
                <li v-for="(a, i) in entry.attachments" :key="a.id">
                  <a :href="`/api/attachments/${a.id}`" class="underline" download>
                    ไฟล์แนบ {{ i + 1 }} ({{ a.mime }})
                  </a>
                </li>
              </ul>
            </dd>
          </div>
        </dl>
        <CommentThread
          v-if="entry && selected"
          :key="selected"
          class="mt-6"
          :endpoint="`/api/advisor/students/${id}/logs/${selected}/comments`"
          @seen="markSeen(selected)"
        />
      </section>

      <template v-if="data.summary.missing.length">
        <h2 class="mb-2 text-lg font-bold">วันที่ยังไม่เขียน</h2>
        <ul class="flex flex-wrap gap-2 text-sm">
          <li
            v-for="d in [...data.summary.missing].reverse()"
            :key="d"
            class="bg-error/10 px-2 py-1"
          >
            {{ d }}
          </li>
        </ul>
      </template>
    </template>
  </UContainer>
</template>
