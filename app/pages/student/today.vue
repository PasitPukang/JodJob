<script setup lang="ts">
import {
  logEntrySchema,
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

const state = reactive<LogEntryInput>({ did: '', learned: '', problem: '', hours: 8 })
const saving = ref(false)
const errorMessage = ref('')
const savedAt = ref('')
const toast = useToast()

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
    hours: entry.hours
  })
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
    toast.add({ title: 'บันทึกแล้ว', color: 'success', icon: 'i-lucide-check' })
  } catch (e) {
    const err = e as { data?: { message?: string } }
    errorMessage.value = err.data?.message ?? 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    saving.value = false
  }
}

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

    <UForm :schema="logEntrySchema" :state="state" class="space-y-5" @submit="onSubmit">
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

      <UButton
        type="submit"
        label="บันทึก"
        block
        size="xl"
        :loading="saving"
        class="min-h-12 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85 active:bg-safety/75"
      />
    </UForm>
  </UContainer>
</template>
