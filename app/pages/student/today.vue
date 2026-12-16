<script setup lang="ts">
import {
  ATTACHMENT_TYPE_LABEL,
  LOCKED_MESSAGE,
  logEntrySchema,
  type Attachment,
  todayInBangkok,
  type LogEntryBody,
  type LogEntryInput,
  type LogResponse
} from '#shared/schemas/log'
import type { FormSubmitEvent } from '@nuxt/ui'

useHead({ title: 'บันทึกวันนี้ | JodJob' })

const today = todayInBangkok()
const dateLabel = new Intl.DateTimeFormat('th-TH', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Bangkok'
}).format(new Date())

const state = reactive<LogEntryInput & { tags: string[] }>({
  did: '',
  learned: '',
  problem: '',
  hours: 8,
  tags: []
})
const files = ref<Attachment[]>([])
const locked = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const savedAt = ref('')
const toast = useToast()

// ขนาดและชนิดไฟล์แนบจากค่าตั้ง (SYS-2) ด่านจริงอยู่ที่ server
const { data: limits } = await useFetch('/api/me/settings')
const maxMb = computed(() => limits.value?.attachmentMaxMb ?? 5)
const accept = computed(() => limits.value?.attachmentTypes.join(',') ?? '')
const typeNames = computed(
  () => limits.value?.attachmentTypes.map((t) => ATTACHMENT_TYPE_LABEL[t] ?? t).join(', ') ?? ''
)

// บันทึกเดิมของวันนี้ (ถ้ามี) มาให้แก้ต่อ
const { data, error } = await useFetch<LogResponse>(`/api/logs/${today}`)
const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลดบันทึกไม่สำเร็จ')
    : ''
)
watchEffect(() => {
  const entry = data.value?.entry
  if (!entry) return
  Object.assign(state, {
    did: entry.did,
    learned: entry.learned ?? '',
    problem: entry.problem ?? '',
    hours: entry.hours,
    tags: [...entry.tags]
  })
  files.value = entry.attachments
  locked.value = entry.locked
  savedAt.value = entry.updatedAt
})

async function onSubmit(event: FormSubmitEvent<LogEntryBody>) {
  errorMessage.value = ''
  saving.value = true
  try {
    const res = await $fetch<LogResponse>(`/api/logs/${today}`, {
      method: 'PUT',
      body: event.data
    })
    savedAt.value = res.entry?.updatedAt ?? ''
    if (res.entry) files.value = res.entry.attachments
    toast.add({ title: 'บันทึกแล้ว', color: 'success', icon: 'i-lucide-check' })
  } catch (e) {
    const err = e as { data?: { message?: string } }
    if (err.data?.message === LOCKED_MESSAGE) locked.value = true
    errorMessage.value = err.data?.message ?? 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    saving.value = false
  }
}

// แท็ก: แนะนำแท็กที่มีอยู่ตามที่พิมพ์ หรือกดสร้างใหม่
const tagSearch = ref('')
const { data: tagData } = useFetch<{ tags: string[] }>('/api/tags', {
  query: { q: tagSearch },
  lazy: true,
  server: false
})
const tagItems = computed(() => [...new Set([...(tagData.value?.tags ?? []), ...state.tags])])
function addTag(name: string) {
  const tag = name.trim().replace(/\s+/g, ' ')
  if (tag && !state.tags.includes(tag)) state.tags.push(tag)
  tagSearch.value = ''
}

// ไฟล์แนบ: อัปโหลดทันทีที่เลือก (ต้องบันทึกวันนี้ก่อน)
const picked = ref<File | null>(null)
const uploading = ref(false)
watch(picked, async (file) => {
  if (!file) return
  errorMessage.value = ''
  if (file.size > maxMb.value * 1024 * 1024) {
    errorMessage.value = `ไฟล์ต้องไม่เกิน ${maxMb.value} MB`
  } else {
    uploading.value = true
    try {
      const body = new FormData()
      body.append('file', file)
      const res = await $fetch<{ attachment: Attachment }>(`/api/logs/${today}/attachments`, {
        method: 'POST',
        body
      })
      files.value = [...files.value, res.attachment]
      toast.add({ title: 'แนบไฟล์แล้ว', color: 'success', icon: 'i-lucide-paperclip' })
    } catch (e) {
      const err = e as { data?: { message?: string } }
      errorMessage.value = err.data?.message ?? 'แนบไฟล์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    } finally {
      uploading.value = false
    }
  }
  picked.value = null
})
const fileLabel = (f: Attachment, i: number) =>
  `${f.mime === 'application/pdf' ? 'PDF' : 'รูป'} ${i + 1} (${(f.sizeBytes / 1024 / 1024).toFixed(1)} MB)`

const fields = [
  { name: 'did', label: 'วันนี้ทำอะไร', required: true, placeholder: 'งานที่ทำ ประชุม หรือสิ่งที่ส่งมอบ' },
  { name: 'learned', label: 'เรียนรู้อะไร', required: false, placeholder: 'ความรู้หรือทักษะใหม่' },
  { name: 'problem', label: 'ปัญหาที่เจอ', required: false, placeholder: 'ถ้ามี และแก้อย่างไร' }
] as const
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-8">
    <div class="mb-6">
      <p class="text-sm text-ink-2">{{ dateLabel }}</p>
      <h1 class="text-4xl font-normal text-ink">บันทึกวันนี้</h1>
      <p v-if="savedAt" class="mt-1 flex items-center gap-1 text-sm text-ink-2">
        <UIcon name="i-lucide-check" class="size-4 text-accent" aria-hidden="true" />
        บันทึกล่าสุด
        {{
          new Date(savedAt).toLocaleTimeString('th-TH', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Bangkok'
          })
        }}
      </p>
    </div>

    <UAlert
      v-if="loadError || errorMessage"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="errorMessage || loadError"
      role="alert"
    />

    <p
      v-if="locked"
      class="mb-5 flex min-h-12 items-center gap-2 rounded-full bg-peach px-5 font-medium text-ink"
      role="status"
    >
      <UIcon name="i-lucide-lock" class="size-5 text-ink-2" />
      บันทึกถูกล็อก แก้ไขไม่ได้
    </p>

    <UForm
      :schema="logEntrySchema"
      :state="state"
      :disabled="locked"
      class="surface space-y-5 p-5 sm:p-7"
      @submit="onSubmit"
    >
      <UFormField
        v-for="f in fields"
        :key="f.name"
        :label="f.label"
        :name="f.name"
        :required="f.required"
      >
        <UTextarea
          v-model="state[f.name]"
          :placeholder="f.placeholder"
          :rows="f.required ? 4 : 2"
          autoresize
          size="xl"
          class="w-full"
        />
      </UFormField>

      <div class="grid gap-5 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <UFormField label="ชั่วโมงทำงาน" name="hours" required>
          <UInputNumber
            v-model="state.hours"
            :min="0.5"
            :max="24"
            :step="0.5"
            size="xl"
            class="w-full"
            :ui="{ base: 'min-h-11 tabular-nums' }"
          />
        </UFormField>

        <UFormField label="แท็กสกิล" name="tags" help="เลือกแท็กเดิมหรือพิมพ์แล้วกดสร้างใหม่">
          <UInputMenu
            v-model="state.tags"
            v-model:search-term="tagSearch"
            :items="tagItems"
            multiple
            create-item
            ignore-filter
            placeholder="เช่น Vue, SQL, ประชุมลูกค้า"
            size="xl"
            class="w-full"
            @create="addTag"
          />
        </UFormField>
      </div>

      <div
        v-if="!locked"
        class="sticky bottom-0 -mx-5 -mb-5 flex justify-end rounded-b-[var(--radius-card)] border-t border-rule bg-paper-2 px-5 py-4 sm:static sm:mx-0 sm:mb-0 sm:px-0 sm:pb-0"
      >
        <UButton
          type="submit"
          label="บันทึก"
          size="xl"
          :loading="saving"
          class="btn-primary min-h-12 w-full justify-center sm:w-auto sm:px-10"
        />
      </div>
    </UForm>

    <section class="mt-8 space-y-3" aria-labelledby="files-heading">
      <h2 id="files-heading" class="text-xl font-medium text-ink">ไฟล์แนบ</h2>
      <p v-if="!savedAt" class="text-sm text-ink-2">บันทึกวันนี้ก่อน แล้วจึงแนบไฟล์ได้</p>
      <template v-else>
        <ul v-if="files.length" class="space-y-2">
          <li v-for="(f, i) in files" :key="f.id">
            <ULink
              :href="`/api/attachments/${f.id}`"
              external
              class="flex min-h-14 items-center gap-3 rounded-[var(--radius-tile)] bg-paper-2 px-3 text-ink transition-colors duration-100 hover:bg-paper-3"
            >
              <span class="grid size-9 place-items-center rounded-full bg-lilac">
                <UIcon
                  :name="f.mime === 'application/pdf' ? 'i-lucide-file-text' : 'i-lucide-image'"
                  class="size-4"
                  aria-hidden="true"
                />
              </span>
              <span class="flex-1">{{ fileLabel(f, i) }}</span>
              <UIcon name="i-lucide-external-link" class="size-4 text-ink-2" aria-hidden="true" />
            </ULink>
          </li>
        </ul>
        <UFileUpload
          v-if="!locked"
          v-model="picked"
          :accept="accept"
          :disabled="uploading"
          label="เลือกรูปหรือ PDF"
          :description="`${typeNames} ไม่เกิน ${maxMb} MB ต่อไฟล์`"
          icon="i-lucide-paperclip"
          class="min-h-28 w-full"
          :ui="{ base: 'rounded-[var(--radius-card)] bg-paper-2' }"
        />
      </template>
    </section>

    <!-- ADV-2: ตอบคอมเมนต์อาจารย์ได้เมื่อมีบันทึกแล้ว (แม้ถูกล็อก) -->
    <CommentThread v-if="savedAt" class="mt-8" :endpoint="`/api/logs/${today}/comments`" />
  </div>
</template>
