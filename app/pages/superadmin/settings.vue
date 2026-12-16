<script setup lang="ts">
import { z } from 'zod'
import { ATTACHMENT_TYPE_LABEL } from '#shared/schemas/log'
import { ATTACHMENT_TYPE_OPTIONS, SETTING_SCHEMAS, type Settings } from '#shared/schemas/settings'

useHead({ title: 'ตั้งค่าระบบ | JodJob' })

// ค่าที่หน้านี้แก้ได้ (maintenance แก้ที่หน้าปิดปรับปรุงของ SYS-4)
type EditKey = Exclude<keyof Settings, 'maintenance'>
type Field = { key: EditKey; label: string; unit?: string; kind: 'number' | 'text' | 'types' }

const groups: { title: string; fields: Field[] }[] = [
  {
    title: 'บันทึก',
    fields: [{ key: 'logLockDays', label: 'จำนวนวันก่อนล็อกบันทึก', unit: 'วัน', kind: 'number' }]
  },
  {
    title: 'ไฟล์แนบ',
    fields: [
      { key: 'attachmentMaxMb', label: 'ขนาดสูงสุดต่อไฟล์', unit: 'MB', kind: 'number' },
      { key: 'attachmentTypes', label: 'ชนิดไฟล์ที่รับ', kind: 'types' }
    ]
  },
  {
    title: 'รหัสผ่านและการล็อกบัญชี',
    fields: [
      { key: 'passwordMinLength', label: 'ความยาวรหัสผ่านขั้นต่ำ', unit: 'ตัว', kind: 'number' },
      { key: 'maxFailedAttempts', label: 'ใส่รหัสผิดได้กี่ครั้งก่อนล็อก', unit: 'ครั้ง', kind: 'number' },
      { key: 'lockMinutes', label: 'เวลาล็อกบัญชี', unit: 'นาที', kind: 'number' }
    ]
  },
  {
    title: 'Session',
    fields: [{ key: 'sessionMaxAgeHours', label: 'อายุ session', unit: 'ชั่วโมง', kind: 'number' }]
  },
  {
    title: 'เล่มรายงาน',
    fields: [
      { key: 'facultyName', label: 'ชื่อคณะ', kind: 'text' },
      { key: 'departmentName', label: 'ชื่อหน่วยงาน', kind: 'text' }
    ]
  }
]
const keys = groups.flatMap((g) => g.fields.map((f) => f.key))

// ตรวจช่วงค่าด้วย schema เดียวกับ server
const schema = z.object(Object.fromEntries(keys.map((k) => [k, SETTING_SCHEMAS[k]])))
const typeItems = ATTACHMENT_TYPE_OPTIONS.map((t) => ({
  label: ATTACHMENT_TYPE_LABEL[t],
  value: t
}))

const { data, error: loadError } = await useFetch('/api/superadmin/settings')
const state = reactive({} as Pick<Settings, EditKey>)
watchEffect(() => {
  if (data.value) Object.assign(state, structuredClone(data.value.settings))
})

const show = (v: unknown) =>
  Array.isArray(v)
    ? v.map((t) => ATTACHMENT_TYPE_LABEL[t] ?? t).join(', ')
    : v === ''
      ? '(ว่าง)'
      : String(v)

const saving = ref(false)
const errorMessage = ref('')
const toast = useToast()

async function onSubmit() {
  errorMessage.value = ''
  const current = data.value?.settings
  // ส่งเฉพาะค่าที่เปลี่ยน server ลง audit ต่อคีย์
  const patch = Object.fromEntries(
    keys
      .filter((k) => JSON.stringify(state[k]) !== JSON.stringify(current?.[k]))
      .map((k) => [k, state[k]])
  )
  if (!Object.keys(patch).length) {
    toast.add({ title: 'ไม่มีค่าที่เปลี่ยน', color: 'neutral', icon: 'i-lucide-info' })
    return
  }
  saving.value = true
  try {
    data.value = await $fetch('/api/superadmin/settings', { method: 'PATCH', body: patch })
    toast.add({ title: 'บันทึกค่าตั้งแล้ว', color: 'success', icon: 'i-lucide-check' })
  } catch (e) {
    const d = (e as { data?: { message?: string; data?: { issues?: { message: string }[] } } }).data
    const issues = d?.data?.issues?.map((i) => i.message).join(', ')
    errorMessage.value = issues
      ? `${d?.message ?? 'บันทึกไม่สำเร็จ'}: ${issues}`
      : (d?.message ?? 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <h1 class="mb-2 text-3xl font-extrabold tracking-tight">ตั้งค่าระบบ</h1>
    <p class="mb-6 text-sm text-muted">เปลี่ยนแล้วมีผลทันทีโดยไม่ต้องรีสตาร์ท ทุกการแก้ลง audit log</p>

    <UAlert
      v-if="loadError"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      description="โหลดค่าตั้งไม่สำเร็จ"
      role="alert"
    />
    <UForm v-else-if="data" :schema="schema" :state="state" class="space-y-8" @submit="onSubmit">
      <section
        v-for="(g, gi) in groups"
        :key="g.title"
        :aria-labelledby="`group-${gi}`"
        class="space-y-4 border border-default p-4"
      >
        <h2 :id="`group-${gi}`" class="text-xl font-bold">{{ g.title }}</h2>
        <UFormField
          v-for="f in g.fields"
          :key="f.key"
          :name="f.key"
          :label="f.unit ? `${f.label} (${f.unit})` : f.label"
          :hint="`ค่าเริ่มต้น: ${show(data.defaults[f.key])}`"
        >
          <UInputNumber
            v-if="f.kind === 'number'"
            v-model="state[f.key] as number"
            :min="0"
            class="w-40"
          />
          <UCheckboxGroup
            v-else-if="f.kind === 'types'"
            v-model="state.attachmentTypes"
            :items="typeItems"
            orientation="horizontal"
          />
          <UInput v-else v-model="state[f.key] as string" maxlength="200" class="w-full" />
        </UFormField>
      </section>

      <UAlert
        v-if="errorMessage"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="errorMessage"
        role="alert"
      />
      <UButton type="submit" label="บันทึกค่าตั้ง" :loading="saving" class="min-h-11" />
    </UForm>
    <UButton to="/admin" label="กลับหน้าแอดมิน" variant="link" class="mt-4 px-0" />
  </UContainer>
</template>
