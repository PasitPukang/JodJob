<script setup lang="ts">
import { formatSlotTime, type StudentSlotsResponse } from '#shared/schemas/slot'

useHead({ title: 'จองรอบพรีเซ็น | JodJob' })

const { data, error, refresh } = await useFetch<StudentSlotsResponse>('/api/me/slots')

const bookingId = ref('')
const actionError = ref('')

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } })?.data?.message ?? fallback
}
const loadError = computed(() => (error.value ? messageOf(error.value, 'โหลดรอบไม่สำเร็จ') : ''))

async function book(id: string) {
  bookingId.value = id
  actionError.value = ''
  try {
    await $fetch(`/api/me/slots/${id}/book`, { method: 'POST' })
  } catch (e) {
    // เช่น "มีคนจองแล้ว": แจ้งแล้วโหลดรายการใหม่ให้รอบนั้นหายไป
    actionError.value = messageOf(e, 'จองไม่สำเร็จ')
  } finally {
    bookingId.value = ''
    await refresh()
  }
}
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <h1 class="mb-4 text-3xl font-extrabold tracking-tight">จองรอบพรีเซ็น</h1>

    <UAlert
      v-if="loadError || actionError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError || actionError"
      role="alert"
    />

    <UAlert
      v-if="data?.mine"
      class="mb-5"
      color="success"
      variant="subtle"
      icon="i-lucide-circle-check"
      title="คุณจองรอบแล้ว"
      :description="formatSlotTime(data.mine.startsAt)"
    />

    <template v-if="data && !data.mine">
      <p v-if="!data.available.length" class="text-muted">ยังไม่มีรอบว่างของอาจารย์ที่ปรึกษา</p>
      <ul v-else class="divide-y divide-default border-y border-default">
        <li v-for="s in data.available" :key="s.id" class="flex items-center gap-3 px-2 py-3">
          <p class="min-w-0 flex-1 font-bold">{{ formatSlotTime(s.startsAt) }}</p>
          <UButton
            label="จอง"
            class="min-h-11"
            :loading="bookingId === s.id"
            :disabled="!!bookingId"
            @click="book(s.id)"
          />
        </li>
      </ul>
    </template>
  </UContainer>
</template>
