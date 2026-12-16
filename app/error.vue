<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const maintenance = computed(
  () =>
    props.error.statusCode === 503 &&
    (props.error.data as { maintenance?: boolean } | undefined)?.maintenance === true
)
const title = computed(() =>
  maintenance.value ? 'ปิดปรับปรุงชั่วคราว' : props.error.statusCode === 404 ? 'ไม่พบหน้านี้' : 'เกิดข้อผิดพลาด'
)
useHead({ title: () => `${title.value} | JodJob` })
</script>

<template>
  <UApp>
    <UContainer class="flex min-h-screen flex-col items-center justify-center gap-4 text-center">
      <UIcon
        :name="maintenance ? 'i-lucide-wrench' : 'i-lucide-circle-alert'"
        class="size-12"
        aria-hidden="true"
      />
      <h1 class="text-3xl font-bold">{{ title }}</h1>
      <p v-if="maintenance || error.statusCode !== 500" class="max-w-xl whitespace-pre-line">
        {{ error.message }}
      </p>
      <div class="flex flex-wrap justify-center gap-3">
        <UButton
          v-if="maintenance"
          label="เข้าสู่ระบบ (ผู้ดูแล)"
          variant="outline"
          @click="clearError({ redirect: '/login' })"
        />
        <UButton v-else label="กลับหน้าแรก" @click="clearError({ redirect: '/' })" />
      </div>
    </UContainer>
  </UApp>
</template>
