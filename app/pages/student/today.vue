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
  <UContainer class="max-w-xl px-4 py-6">
    <div class="mb-6 space-y-1">
      <p class="text-sm text-muted">{{ dateLabel }}</p>
      <h1 class="text-3xl font-extrabold tracking-tight">บันทึกวันนี้</h1>
      <p v-if="savedAt" class="text-sm text-muted">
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

    <UForm
      :schema="logEntrySchema"
      :state="state"
      :disabled="locked"
      class="space-y-5"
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
          :ui="{ base: 'rounded-none' }"
        />
      </UFormField>

      <UFormField label="ชั่วโมงทำงาน" name="hours" required>
        <UInputNumber
          v-model="state.hours"
          :min="0.5"
          :max="24"
          :step="0.5"
          size="xl"
          class="w-40"
          :ui="{ base: 'min-h-11 rounded-none' }"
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
          :ui="{ base: 'rounded-none' }"
          @create="addTag"
        />
      </UFormField>

      <p
        v-if="locked"
        class="flex min-h-12 items-center justify-center gap-2 bg-elevated font-bold"
        role="status"
      >
        <UIcon name="i-lucide-lock" class="size-5" />
        บันทึกถูกล็อก แก้ไขไม่ได้
      </p>
      <UButton
        v-else
        type="submit"
        label="บันทึก"
        block
        size="xl"
        :loading="saving"
        class="min-h-12 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85 active:bg-safety/75"
      />
    </UForm>

    <section class="mt-8 space-y-3" aria-labelledby="files-heading">
      <h2 id="files-heading" class="text-lg font-bold">ไฟล์แนบ</h2>
      <p v-if="!savedAt" class="text-sm text-muted">บันทึกวันนี้ก่อน แล้วจึงแนบไฟล์ได้</p>
      <template v-else>
        <ul v-if="files.length" class="space-y-1">
          <li v-for="(f, i) in files" :key="f.id">
            <ULink :href="`/api/attachments/${f.id}`" external class="underline">
              {{ fileLabel(f, i) }}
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
        />
      </template>
    </section>

    <!-- ADV-2: ตอบคอมเมนต์อาจารย์ได้เมื่อมีบันทึกแล้ว (แม้ถูกล็อก) -->
    <CommentThread v-if="savedAt" class="mt-8" :endpoint="`/api/logs/${today}/comments`" />
  </UContainer>
</template>
