<script setup lang="ts">
import { LOG_TIME_ZONE } from '#shared/schemas/log'
import type {
  HighlightResponse,
  PresentationHighlight,
  PresentationLogItem,
  PresentationReflection,
  PresentationSkill,
  PresentationSummary,
  PresentationWeek
} from '#shared/schemas/presentation'

useHead({ title: 'สรุปงานพรีเซ็น | JodJob' })

const { data, error, status, refresh } = await useFetch<PresentationSummary>('/api/me/presentation')

const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลดสรุปงานพรีเซ็นไม่สำเร็จ')
    : ''
)

const actionError = ref('')
const generating = computed(() => status.value === 'pending')
const toggling = ref<Record<string, boolean>>({})
const toast = useToast()

// ซ่อนและเรียงลำดับเฉพาะบนหน้าเว็บ (ไม่บันทึกลง DB)
type OrderSection = 'highlights' | 'weeks' | 'skills' | 'learnings' | 'problems'
const hiddenKeys = ref<Record<string, boolean>>({})
const orders = reactive<Record<OrderSection, string[]>>({
  highlights: [],
  weeks: [],
  skills: [],
  learnings: [],
  problems: []
})

const hiddenCount = computed(() => Object.values(hiddenKeys.value).filter(Boolean).length)
const hasCustomOrder = computed(() => Object.values(orders).some((list) => list.length > 0))

function isHidden(fullKey: string) {
  return Boolean(hiddenKeys.value[fullKey])
}

function hideItem(fullKey: string) {
  hiddenKeys.value = { ...hiddenKeys.value, [fullKey]: true }
}

function showAllHidden() {
  hiddenKeys.value = {}
}

function resetPresentationView() {
  hiddenKeys.value = {}
  orders.highlights = []
  orders.weeks = []
  orders.skills = []
  orders.learnings = []
  orders.problems = []
}

function orderedVisible<T>(
  items: T[],
  keyOf: (item: T) => string,
  prefix: string,
  orderList: string[]
): T[] {
  const visible = items.filter((item) => !isHidden(`${prefix}:${keyOf(item)}`))
  if (!orderList.length) return visible
  const rank = new Map(orderList.map((k, i) => [k, i]))
  return [...visible].sort((a, b) => {
    const ra = rank.get(keyOf(a)) ?? Number.MAX_SAFE_INTEGER
    const rb = rank.get(keyOf(b)) ?? Number.MAX_SAFE_INTEGER
    return ra - rb
  })
}

function moveVisible(section: OrderSection, visibleKeys: string[], key: string, delta: -1 | 1) {
  const idx = visibleKeys.indexOf(key)
  const targetIdx = idx + delta
  if (idx < 0 || targetIdx < 0 || targetIdx >= visibleKeys.length) return
  const next = [...visibleKeys]
  ;[next[idx], next[targetIdx]] = [next[targetIdx]!, next[idx]!]
  const hiddenRest = orders[section].filter((k) => !next.includes(k))
  orders[section] = [...next, ...hiddenRest]
}

const visibleHighlights = computed<PresentationHighlight[]>(() =>
  orderedVisible(data.value?.highlights ?? [], (h) => h.workDate, 'highlight', orders.highlights)
)

const visibleWeeks = computed<PresentationWeek[]>(() =>
  orderedVisible(data.value?.weeks ?? [], (w) => w.weekStart, 'week', orders.weeks)
)

function visibleWeekEntries(week: PresentationWeek): PresentationLogItem[] {
  return week.entries.filter((e) => !isHidden(`entry:${e.workDate}`))
}

const visibleSkills = computed<PresentationSkill[]>(() =>
  orderedVisible(data.value?.skills ?? [], (s) => s.tag, 'skill', orders.skills)
)

const maxSkillHours = computed(() => Math.max(...(data.value?.skills ?? []).map((s) => s.hours), 0))

const visibleLearnings = computed<PresentationReflection[]>(() =>
  orderedVisible(data.value?.learnings ?? [], (r) => r.workDate, 'learning', orders.learnings)
)

const visibleProblems = computed<PresentationReflection[]>(() =>
  orderedVisible(data.value?.problems ?? [], (r) => r.workDate, 'problem', orders.problems)
)

const reflectionSections = computed(() => [
  {
    section: 'learnings' as const,
    prefix: 'learning',
    title: 'สิ่งที่เรียนรู้',
    emptyText: 'ไม่มีรายการสิ่งที่เรียนรู้ที่แสดงอยู่',
    items: visibleLearnings.value
  },
  {
    section: 'problems' as const,
    prefix: 'problem',
    title: 'ปัญหาที่เจอ',
    emptyText: 'ไม่มีรายการปัญหาที่แสดงอยู่',
    items: visibleProblems.value
  }
])

const dateFormatter = new Intl.DateTimeFormat('th-TH', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: LOG_TIME_ZONE
})

function formatThaiDate(workDate: string): string {
  return dateFormatter.format(new Date(`${workDate}T12:00:00+07:00`))
}

async function generateSummary() {
  actionError.value = ''
  await refresh()
  if (!error.value) {
    toast.add({ title: 'อัปเดตสรุปงานพรีเซ็นแล้ว', color: 'success', icon: 'i-lucide-check' })
  }
}

// โหมดนำเสนอ: 5 หัวข้อ (0 หัวเรื่อง+สถิติ, 1 งานเด่น, 2 สกิล, 3 ไทม์ไลน์, 4 ปัญหาและสิ่งที่เรียนรู้)
const SLIDE_COUNT = 5
const root = ref<HTMLElement | null>(null)
const presenting = ref(false)
const slide = ref(0)

const slideCls = (n: number) => (presenting.value && slide.value !== n ? 'pre-off' : '')

async function startPresenting() {
  slide.value = 0
  presenting.value = true
  // Safari บน iPhone ไม่มี Fullscreen API: ยังเห็นเป็นเต็มหน้าต่างผ่าน CSS แทน
  try {
    await root.value?.requestFullscreen?.()
  } catch {
    // ผู้ใช้ปฏิเสธหรือเบราว์เซอร์ไม่รองรับ ใช้โหมดเต็มหน้าต่างต่อ
  }
}

function printPage() {
  window.print()
}

function stopPresenting() {
  presenting.value = false
  if (document.fullscreenElement) void document.exitFullscreen()
}

function goSlide(delta: -1 | 1) {
  slide.value = Math.min(SLIDE_COUNT - 1, Math.max(0, slide.value + delta))
  root.value?.scrollTo({ top: 0 })
}

function onKeydown(e: KeyboardEvent) {
  if (!presenting.value) return
  if (e.key === 'ArrowRight' || e.key === 'PageDown') goSlide(1)
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') goSlide(-1)
  else if (e.key === 'Escape') stopPresenting()
  else return
  e.preventDefault()
}

// ออกจากเต็มจอด้วย Esc ของเบราว์เซอร์ ต้องปิดโหมดนำเสนอตามด้วย
function onFullscreenChange() {
  if (!document.fullscreenElement) presenting.value = false
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
})

async function toggleHighlight(workDate: string, nextValue: boolean) {
  if (toggling.value[workDate]) return
  actionError.value = ''
  toggling.value = { ...toggling.value, [workDate]: true }
  try {
    await $fetch<HighlightResponse>(`/api/logs/${workDate}/highlight`, {
      method: 'PUT',
      body: { isHighlight: nextValue }
    })
    await refresh()
    toast.add({
      title: nextValue ? 'ติดดาวเป็นงานเด่นแล้ว' : 'เอาดาวออกแล้ว',
      color: 'success',
      icon: 'i-lucide-star'
    })
  } catch (e) {
    const err = e as { data?: { message?: string } }
    actionError.value = err.data?.message ?? 'เปลี่ยนสถานะติดดาวไม่สำเร็จ'
  } finally {
    toggling.value = { ...toggling.value, [workDate]: false }
  }
}
</script>

<template>
  <div ref="root" class="pre-root" :class="{ presenting, 'bg-default': presenting }">
    <UContainer class="px-4 py-6" :class="presenting ? 'max-w-5xl' : 'max-w-3xl'">
      <div class="mb-6 flex flex-wrap items-start justify-between gap-4" :class="slideCls(0)">
        <div>
          <UButton
            to="/student"
            label="กลับหน้าหลัก"
            icon="i-lucide-arrow-left"
            variant="link"
            class="mb-1 px-0"
          />
          <h1 class="text-3xl font-extrabold tracking-tight">สรุปงานพรีเซ็น</h1>
          <p class="mt-1 text-sm text-muted">
            รวบรวมจากบันทึกรายวันทั้งหมด สามารถติดดาวงานเด่น ซ่อน หรือเรียงลำดับบนหน้านี้ได้
          </p>
        </div>
        <div class="pre-hide flex flex-wrap gap-2">
          <UButton
            label="โหมดนำเสนอ"
            icon="i-lucide-presentation"
            size="lg"
            variant="outline"
            color="neutral"
            :disabled="!data?.totalLogs"
            class="min-h-11 rounded-none"
            @click="startPresenting"
          />
          <UButton
            label="พิมพ์ / บันทึก PDF"
            icon="i-lucide-printer"
            size="lg"
            variant="outline"
            color="neutral"
            :disabled="!data?.totalLogs"
            class="min-h-11 rounded-none"
            @click="printPage"
          />
          <UButton
            label="สร้างสรุปงานพรีเซ็น"
            icon="i-lucide-refresh-cw"
            size="lg"
            :loading="generating"
            class="min-h-11 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85"
            @click="generateSummary"
          />
        </div>
      </div>

      <UAlert
        v-if="loadError || actionError"
        class="pre-hide mb-5"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="actionError || loadError"
        role="alert"
      />

      <div
        v-if="hiddenCount || hasCustomOrder"
        class="pre-hide mb-5 flex flex-wrap items-center justify-between gap-2 border border-default bg-elevated px-4 py-3 text-sm"
      >
        <span>
          <template v-if="hiddenCount">ซ่อนอยู่ {{ hiddenCount }} รายการ</template>
          <template v-if="hiddenCount && hasCustomOrder"> · </template>
          <template v-if="hasCustomOrder">ปรับลำดับชั่วคราวแล้ว</template>
        </span>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-if="hiddenCount"
            label="แสดงที่ซ่อนทั้งหมด"
            icon="i-lucide-eye"
            size="sm"
            variant="outline"
            color="neutral"
            class="rounded-none"
            @click="showAllHidden"
          />
          <UButton
            label="รีเซ็ตมุมมอง"
            icon="i-lucide-rotate-ccw"
            size="sm"
            variant="ghost"
            color="neutral"
            class="rounded-none"
            @click="resetPresentationView"
          />
        </div>
      </div>

      <template v-if="data">
        <div v-if="!data.totalLogs" class="border border-default bg-elevated p-6 text-center">
          <p class="mb-4 text-muted">ยังไม่มีบันทึกรายวันสำหรับสรุปงานพรีเซ็น</p>
          <UButton
            to="/student/today"
            label="เขียนบันทึกวันนี้"
            size="xl"
            class="min-h-12 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85"
          />
        </div>

        <template v-else>
          <dl class="mb-8 grid grid-cols-3 gap-3" :class="slideCls(0)">
            <div class="bg-elevated p-4">
              <dt class="text-sm text-muted">ชั่วโมงรวม</dt>
              <dd class="text-3xl font-extrabold">{{ data.totalHours }}</dd>
            </div>
            <div class="bg-elevated p-4">
              <dt class="text-sm text-muted">จำนวนบันทึก</dt>
              <dd class="text-3xl font-extrabold">{{ data.totalLogs }}</dd>
            </div>
            <div class="bg-elevated p-4">
              <dt class="text-sm text-muted">งานเด่น</dt>
              <dd class="text-3xl font-extrabold">{{ visibleHighlights.length }}</dd>
            </div>
          </dl>

          <!-- 1. งานเด่นพร้อมรูป -->
          <section
            class="pre-slide mb-10"
            :class="slideCls(1)"
            aria-labelledby="highlights-heading"
          >
            <div class="mb-3 flex items-center justify-between">
              <h2 id="highlights-heading" class="text-xl font-extrabold">งานเด่น</h2>
              <span class="text-sm text-muted">ติดดาวจากรายการรายสัปดาห์ด้านล่าง</span>
            </div>

            <p
              v-if="!visibleHighlights.length"
              class="border border-default p-4 text-sm text-muted"
            >
              ยังไม่มีงานเด่นที่แสดงอยู่ กดปุ่มดาวในไทม์ไลน์รายสัปดาห์เพื่อเลือกงานเด่น
            </p>

            <ul v-else class="space-y-4">
              <li
                v-for="(item, idx) in visibleHighlights"
                :key="item.workDate"
                class="border border-default p-4"
              >
                <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-bold">{{ formatThaiDate(item.workDate) }}</span>
                    <span class="text-sm text-muted"
                      >({{ item.workDate }} · {{ item.hours }} ชม.)</span
                    >
                  </div>
                  <div class="flex items-center gap-1">
                    <UButton
                      icon="i-lucide-arrow-up"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      :disabled="idx === 0"
                      aria-label="เลื่อนงานเด่นขึ้น"
                      @click="
                        moveVisible(
                          'highlights',
                          visibleHighlights.map((h) => h.workDate),
                          item.workDate,
                          -1
                        )
                      "
                    />
                    <UButton
                      icon="i-lucide-arrow-down"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      :disabled="idx === visibleHighlights.length - 1"
                      aria-label="เลื่อนงานเด่นลง"
                      @click="
                        moveVisible(
                          'highlights',
                          visibleHighlights.map((h) => h.workDate),
                          item.workDate,
                          1
                        )
                      "
                    />
                    <UButton
                      icon="i-lucide-eye-off"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      aria-label="ซ่อนงานเด่นนี้"
                      @click="hideItem(`highlight:${item.workDate}`)"
                    />
                    <UButton
                      icon="i-lucide-star"
                      label="เอาดาวออก"
                      size="xs"
                      variant="outline"
                      color="warning"
                      class="rounded-none"
                      :loading="Boolean(toggling[item.workDate])"
                      @click="toggleHighlight(item.workDate, false)"
                    />
                  </div>
                </div>

                <p class="whitespace-pre-wrap">{{ item.did }}</p>

                <p v-if="item.learned" class="mt-2 text-sm text-muted whitespace-pre-wrap">
                  สิ่งที่เรียนรู้: {{ item.learned }}
                </p>

                <div v-if="item.tags.length" class="mt-3 flex flex-wrap gap-1">
                  <UBadge
                    v-for="tag in item.tags"
                    :key="tag"
                    :label="tag"
                    color="neutral"
                    variant="subtle"
                  />
                </div>

                <div v-if="item.images.length" class="mt-3 grid gap-3 sm:grid-cols-2">
                  <a
                    v-for="(img, imgIdx) in item.images"
                    :key="img.id"
                    :href="img.url"
                    target="_blank"
                    rel="noopener"
                    class="block border border-default bg-elevated"
                  >
                    <img
                      :src="img.url"
                      :alt="`รูปงานเด่น ${item.workDate} รูปที่ ${imgIdx + 1}`"
                      class="max-h-56 w-full object-contain"
                      loading="lazy"
                    />
                  </a>
                </div>

                <ul
                  v-if="item.attachments.some((a) => !a.mime.startsWith('image/'))"
                  class="mt-2 space-y-1 text-sm"
                >
                  <li
                    v-for="(att, attIdx) in item.attachments.filter(
                      (a) => !a.mime.startsWith('image/')
                    )"
                    :key="att.id"
                  >
                    <ULink :href="att.url" external class="underline">
                      เอกสารแนบ {{ attIdx + 1 }} ({{ att.mime }})
                    </ULink>
                  </li>
                </ul>
              </li>
            </ul>
          </section>

          <!-- 2. สกิลเรียงตามชั่วโมง -->
          <section class="pre-slide mb-10" :class="slideCls(2)" aria-labelledby="skills-heading">
            <h2 id="skills-heading" class="mb-3 text-xl font-extrabold">สกิลเรียงตามชั่วโมง</h2>

            <p v-if="!visibleSkills.length" class="border border-default p-4 text-sm text-muted">
              ไม่มีข้อมูลแท็กสกิลที่แสดงอยู่
            </p>

            <ul v-else class="divide-y divide-default border-y border-default">
              <li
                v-for="(skill, idx) in visibleSkills"
                :key="skill.tag"
                class="flex items-center gap-3 py-3"
              >
                <div class="min-w-0 flex-1">
                  <div class="mb-1 flex items-baseline justify-between gap-2">
                    <span class="truncate font-bold">{{ skill.tag }}</span>
                    <span class="shrink-0 text-sm text-muted">
                      {{ skill.hours }} ชม. · {{ skill.count }} วัน
                    </span>
                  </div>
                  <div class="h-2 w-full bg-elevated">
                    <div
                      class="h-full bg-safety"
                      :style="{
                        width: maxSkillHours
                          ? `${Math.round((skill.hours / maxSkillHours) * 100)}%`
                          : '0%'
                      }"
                    />
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <UButton
                    icon="i-lucide-arrow-up"
                    size="xs"
                    variant="ghost"
                    color="neutral"
                    :disabled="idx === 0"
                    aria-label="เลื่อนสกิลขึ้น"
                    @click="
                      moveVisible(
                        'skills',
                        visibleSkills.map((s) => s.tag),
                        skill.tag,
                        -1
                      )
                    "
                  />
                  <UButton
                    icon="i-lucide-arrow-down"
                    size="xs"
                    variant="ghost"
                    color="neutral"
                    :disabled="idx === visibleSkills.length - 1"
                    aria-label="เลื่อนสกิลลง"
                    @click="
                      moveVisible(
                        'skills',
                        visibleSkills.map((s) => s.tag),
                        skill.tag,
                        1
                      )
                    "
                  />
                  <UButton
                    icon="i-lucide-eye-off"
                    size="xs"
                    variant="ghost"
                    color="neutral"
                    aria-label="ซ่อนสกิลนี้"
                    @click="hideItem(`skill:${skill.tag}`)"
                  />
                </div>
              </li>
            </ul>
          </section>

          <!-- 3. Timeline รายสัปดาห์ -->
          <section class="pre-slide mb-10" :class="slideCls(3)" aria-labelledby="timeline-heading">
            <h2 id="timeline-heading" class="mb-3 text-xl font-extrabold">ไทม์ไลน์รายสัปดาห์</h2>

            <p v-if="!visibleWeeks.length" class="border border-default p-4 text-sm text-muted">
              ไม่มีสัปดาห์ที่แสดงอยู่
            </p>

            <div v-else class="space-y-4">
              <article
                v-for="(week, idx) in visibleWeeks"
                :key="week.weekStart"
                class="border border-default p-4"
              >
                <div
                  class="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-default pb-2"
                >
                  <div>
                    <h3 class="font-bold">
                      สัปดาห์ที่ {{ week.weekNumber }} ({{ formatThaiDate(week.weekStart) }} –
                      {{ formatThaiDate(week.weekEnd) }})
                    </h3>
                    <p class="text-xs text-muted">
                      {{ week.weekStart }} ถึง {{ week.weekEnd }} · รวม {{ week.totalHours }} ชม.
                    </p>
                  </div>
                  <div class="flex items-center gap-1">
                    <UButton
                      icon="i-lucide-arrow-up"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      :disabled="idx === 0"
                      aria-label="เลื่อนสัปดาห์ขึ้น"
                      @click="
                        moveVisible(
                          'weeks',
                          visibleWeeks.map((w) => w.weekStart),
                          week.weekStart,
                          -1
                        )
                      "
                    />
                    <UButton
                      icon="i-lucide-arrow-down"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      :disabled="idx === visibleWeeks.length - 1"
                      aria-label="เลื่อนสัปดาห์ลง"
                      @click="
                        moveVisible(
                          'weeks',
                          visibleWeeks.map((w) => w.weekStart),
                          week.weekStart,
                          1
                        )
                      "
                    />
                    <UButton
                      icon="i-lucide-eye-off"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      aria-label="ซ่อนสัปดาห์นี้"
                      @click="hideItem(`week:${week.weekStart}`)"
                    />
                  </div>
                </div>

                <ul class="divide-y divide-default">
                  <li
                    v-for="entry in visibleWeekEntries(week)"
                    :key="entry.workDate"
                    class="py-3 first:pt-0 last:pb-0"
                  >
                    <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2 text-sm">
                        <span class="font-bold">{{ formatThaiDate(entry.workDate) }}</span>
                        <span class="text-muted">{{ entry.hours }} ชม.</span>
                        <span v-if="entry.attachments.length" class="text-muted">
                          · {{ entry.attachments.length }} ไฟล์แนบ
                        </span>
                      </div>
                      <div class="flex items-center gap-1">
                        <UButton
                          icon="i-lucide-eye-off"
                          size="xs"
                          variant="ghost"
                          color="neutral"
                          aria-label="ซ่อนบันทึกวันนี้"
                          @click="hideItem(`entry:${entry.workDate}`)"
                        />
                        <UButton
                          icon="i-lucide-star"
                          :label="entry.isHighlight ? 'งานเด่น' : 'ติดดาว'"
                          size="xs"
                          :variant="entry.isHighlight ? 'solid' : 'outline'"
                          :color="entry.isHighlight ? 'warning' : 'neutral'"
                          class="rounded-none"
                          :aria-pressed="entry.isHighlight"
                          :loading="Boolean(toggling[entry.workDate])"
                          @click="toggleHighlight(entry.workDate, !entry.isHighlight)"
                        />
                      </div>
                    </div>
                    <p class="whitespace-pre-wrap text-sm">{{ entry.did }}</p>
                    <div v-if="entry.tags.length" class="mt-2 flex flex-wrap gap-1">
                      <UBadge
                        v-for="tag in entry.tags"
                        :key="tag"
                        :label="tag"
                        color="neutral"
                        variant="subtle"
                        size="sm"
                      />
                    </div>
                  </li>
                </ul>
              </article>
            </div>
          </section>

          <!-- 4. ปัญหาและสิ่งที่เรียนรู้ -->
          <section
            class="pre-slide mb-6 grid gap-6 md:grid-cols-2"
            :class="slideCls(4)"
            aria-labelledby="reflection-heading"
          >
            <h2 id="reflection-heading" class="sr-only">ปัญหาและสิ่งที่เรียนรู้</h2>

            <div v-for="sec in reflectionSections" :key="sec.section">
              <h3 class="mb-3 text-xl font-extrabold">{{ sec.title }}</h3>
              <p v-if="!sec.items.length" class="border border-default p-4 text-sm text-muted">
                {{ sec.emptyText }}
              </p>
              <ul v-else class="space-y-2">
                <li
                  v-for="(item, idx) in sec.items"
                  :key="item.workDate"
                  class="border border-default p-3 text-sm"
                >
                  <div class="mb-1 flex items-center justify-between gap-2">
                    <span class="font-bold text-muted">{{ formatThaiDate(item.workDate) }}</span>
                    <div class="flex items-center gap-1">
                      <UButton
                        icon="i-lucide-arrow-up"
                        size="xs"
                        variant="ghost"
                        color="neutral"
                        :disabled="idx === 0"
                        aria-label="เลื่อนขึ้น"
                        @click="
                          moveVisible(
                            sec.section,
                            sec.items.map((r) => r.workDate),
                            item.workDate,
                            -1
                          )
                        "
                      />
                      <UButton
                        icon="i-lucide-arrow-down"
                        size="xs"
                        variant="ghost"
                        color="neutral"
                        :disabled="idx === sec.items.length - 1"
                        aria-label="เลื่อนลง"
                        @click="
                          moveVisible(
                            sec.section,
                            sec.items.map((r) => r.workDate),
                            item.workDate,
                            1
                          )
                        "
                      />
                      <UButton
                        icon="i-lucide-eye-off"
                        size="xs"
                        variant="ghost"
                        color="neutral"
                        aria-label="ซ่อนรายการนี้"
                        @click="hideItem(`${sec.prefix}:${item.workDate}`)"
                      />
                    </div>
                  </div>
                  <p class="whitespace-pre-wrap">{{ item.text }}</p>
                </li>
              </ul>
            </div>
          </section>
        </template>
      </template>
    </UContainer>

    <div
      v-if="presenting"
      class="pre-nav-bar fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 border border-default bg-default px-3 py-2"
    >
      <UButton
        icon="i-lucide-chevron-left"
        variant="ghost"
        color="neutral"
        class="pre-nav"
        :disabled="slide === 0"
        aria-label="หัวข้อก่อนหน้า"
        @click="goSlide(-1)"
      />
      <span class="text-sm tabular-nums" aria-live="polite"
        >{{ slide + 1 }} / {{ SLIDE_COUNT }}</span
      >
      <UButton
        icon="i-lucide-chevron-right"
        variant="ghost"
        color="neutral"
        class="pre-nav"
        :disabled="slide === SLIDE_COUNT - 1"
        aria-label="หัวข้อถัดไป"
        @click="goSlide(1)"
      />
      <UButton
        icon="i-lucide-x"
        label="ออก"
        variant="outline"
        color="neutral"
        class="pre-nav"
        @click="stopPresenting"
      />
    </div>
  </div>
</template>

<style>
.pre-root.presenting {
  position: fixed;
  inset: 0;
  z-index: 50;
  overflow: auto;
}
.pre-root.presenting button:not(.pre-nav),
.pre-root.presenting .pre-hide {
  display: none;
}
@media screen {
  .pre-root .pre-off {
    display: none;
  }
}
/* พิมพ์ทุกหัวข้อ หัวข้อละหน้า A4 แนวนอน ไม่ว่าตอนนั้นอยู่โหมดนำเสนอหรือไม่ */
@media print {
  @page {
    size: A4 landscape;
    margin: 10mm;
  }
  .pre-root.presenting {
    position: static;
    overflow: visible;
  }
  .pre-root button,
  .pre-root .pre-hide,
  .pre-nav-bar {
    display: none !important;
  }
  .pre-slide {
    break-before: page;
  }
  .pre-root li,
  .pre-root article {
    break-inside: avoid;
  }
  .pre-root img {
    max-width: 100%;
    max-height: 90mm;
  }
}
</style>
