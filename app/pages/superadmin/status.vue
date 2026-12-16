<script setup lang="ts">
import type { MaintenanceState, SystemStatus } from '#shared/schemas/system-status'

useHead({ title: 'สถานะระบบ | JodJob' })

const toast = useToast()
const { data: status, error, refresh } = await useFetch<SystemStatus>('/api/superadmin/status')
const form = reactive<MaintenanceState>({ enabled: false, message: '' })
watch(
  () => status.value?.maintenance,
  (m) => m && Object.assign(form, m),
  { immediate: true }
)
const saving = ref(false)
const formError = ref('')

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

async function save() {
  saving.value = true
  formError.value = ''
  try {
    const next = await $fetch<MaintenanceState>('/api/superadmin/maintenance', {
      method: 'PUT',
      body: { ...form }
    })
    useState<MaintenanceState | null>('maintenance').value = next
    toast.add({ title: next.enabled ? 'เปิดโหมดปิดปรับปรุงแล้ว' : 'ปิดโหมดปิดปรับปรุงแล้ว' })
    await refresh()
  } catch (e) {
    const err = e as { data?: { message?: string; data?: { issues?: { message: string }[] } } }
    formError.value = err.data?.data?.issues?.[0]?.message ?? err.data?.message ?? 'บันทึกไม่สำเร็จ'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <h1 class="mb-6 text-3xl font-extrabold tracking-tight">สถานะระบบ</h1>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      description="โหลดสถานะระบบไม่สำเร็จ"
      role="alert"
    />
    <template v-else-if="status">
      <dl class="mb-8 grid gap-3 sm:grid-cols-2">
        <div class="border border-concrete p-4">
          <dt class="text-sm text-muted">ฐานข้อมูล</dt>
          <dd class="font-bold">เชื่อมต่อได้ ({{ status.db.latencyMs }} ms)</dd>
          <dd class="text-sm text-muted">PostgreSQL {{ status.db.version ?? '-' }}</dd>
        </div>
        <div class="border border-concrete p-4">
          <dt class="text-sm text-muted">เวอร์ชันแอป</dt>
          <dd class="font-bold">{{ status.app.version }}</dd>
          <dd v-if="status.app.commit" class="text-sm text-muted">{{ status.app.commit }}</dd>
        </div>
        <div class="border border-concrete p-4">
          <dt class="text-sm text-muted">พื้นที่ไฟล์แนบ</dt>
          <dd class="font-bold">{{ formatBytes(status.attachments.totalBytes) }}</dd>
          <dd class="text-sm text-muted">{{ status.attachments.count }} ไฟล์</dd>
        </div>
        <div class="border border-concrete p-4">
          <dt class="text-sm text-muted">โหมดปิดปรับปรุง</dt>
          <dd class="font-bold">{{ status.maintenance.enabled ? 'เปิดอยู่' : 'ปิดอยู่' }}</dd>
        </div>
      </dl>

      <section aria-labelledby="maintenance-title">
        <h2 id="maintenance-title" class="mb-2 text-xl font-bold">โหมดปิดปรับปรุง</h2>
        <p class="mb-4 text-sm text-muted">
          เมื่อเปิด ผู้ใช้อื่นจะเห็นข้อความนี้และใช้งานไม่ได้ ซูเปอร์แอดมินยังเข้าได้ตามปกติ
        </p>
        <form class="space-y-4" @submit.prevent="save">
          <USwitch v-model="form.enabled" label="เปิดโหมดปิดปรับปรุง" />
          <UFormField label="ข้อความแจ้งผู้ใช้" name="message" hint="ไม่เกิน 500 ตัว">
            <UTextarea
              v-model="form.message"
              :maxlength="500"
              :rows="3"
              class="w-full"
              placeholder="ระบบปิดปรับปรุงชั่วคราว กรุณากลับมาใหม่ภายหลัง"
            />
          </UFormField>
          <p v-if="formError" class="text-sm text-error" role="alert">{{ formError }}</p>
          <UButton type="submit" label="บันทึก" :loading="saving" class="min-h-11" />
        </form>
      </section>
    </template>
    <UButton to="/admin" label="กลับหน้าแอดมิน" variant="link" class="mt-4 px-0" />
  </UContainer>
</template>
