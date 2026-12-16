<script setup lang="ts">
import { formatSlotTime, type AdvisorSlotsResponse } from '#shared/schemas/slot'

useHead({ title: 'รอบพรีเซ็น | JodJob' })

const { data, error, refresh } = await useFetch<AdvisorSlotsResponse>('/api/advisor/slots')

const form = reactive({ cohortId: '', startsAt: '' })
const saving = ref(false)
const formError = ref('')

const cohortItems = computed(() =>
  (data.value?.cohorts ?? []).map((c) => ({ label: c.name, value: c.id }))
)
const cohortName = (id: string) => data.value?.cohorts.find((c) => c.id === id)?.name ?? '-'

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } })?.data?.message ?? fallback
}
const loadError = computed(() => (error.value ? messageOf(error.value, 'โหลดรอบไม่สำเร็จ') : ''))

async function create() {
  saving.value = true
  formError.value = ''
  try {
    await $fetch('/api/advisor/slots', {
      method: 'POST',
      // datetime-local ไม่มี timezone: ตีความเป็นเวลาไทย
      body: {
        cohortId: form.cohortId,
        startsAt: new Date(`${form.startsAt}:00+07:00`).toISOString()
      }
    })
    form.startsAt = ''
    await refresh()
  } catch (e) {
    formError.value = messageOf(e, 'สร้างรอบไม่สำเร็จ')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <h1 class="mb-4 text-3xl font-extrabold tracking-tight">รอบพรีเซ็น</h1>

    <UAlert
      v-if="loadError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <form class="mb-3 flex flex-wrap items-end gap-4" @submit.prevent="create">
      <UFormField label="รุ่น" name="cohort" required>
        <USelect v-model="form.cohortId" :items="cohortItems" placeholder="เลือกรุ่น" class="w-56" />
      </UFormField>
      <UFormField label="วันและเวลา (เวลาไทย)" name="startsAt" required>
        <UInput v-model="form.startsAt" type="datetime-local" />
      </UFormField>
      <UButton
        type="submit"
        label="สร้างรอบ"
        class="min-h-11"
        :loading="saving"
        :disabled="saving || !form.cohortId || !form.startsAt"
      />
    </form>

    <UAlert
      v-if="formError"
      class="mb-3"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="formError"
      role="alert"
    />

    <p v-if="data && !data.slots.length" class="mt-6 text-muted">ยังไม่มีรอบพรีเซ็น</p>
    <ul v-else-if="data" class="mt-6 divide-y divide-default border-y border-default">
      <li v-for="s in data.slots" :key="s.id" class="flex flex-wrap items-center gap-3 px-2 py-3">
        <div class="min-w-0 flex-1">
          <p class="font-bold">{{ formatSlotTime(s.startsAt) }}</p>
          <p class="text-sm text-muted">รุ่น {{ cohortName(s.cohortId) }}</p>
        </div>
        <UBadge
          :label="s.studentName ?? 'ว่าง'"
          :color="s.studentName ? 'primary' : 'neutral'"
          variant="subtle"
        />
      </li>
    </ul>
  </UContainer>
</template>
