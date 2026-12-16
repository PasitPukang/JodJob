<script setup lang="ts">
import {
  PASSWORD_MIN_LENGTH,
  changePasswordSchema,
  type ChangePasswordInput
} from '#shared/schemas/auth'
import type { FormSubmitEvent } from '@nuxt/ui'

useHead({ title: 'เปลี่ยนรหัสผ่าน | JodJob' })

const { changePassword } = useAuth()
const { user } = useUserSession()
// ความยาวขั้นต่ำที่ซูเปอร์แอดมินตั้ง (SYS-2) server ตรวจซ้ำเสมอ
const { data: limits } = await useFetch('/api/me/settings')
const minLength = computed(() => limits.value?.passwordMinLength ?? PASSWORD_MIN_LENGTH)

const state = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const showPassword = ref(false)
const loading = ref(false)
const errorMessage = ref('')

const fields = [
  { name: 'currentPassword', label: 'รหัสผ่านเดิม', autocomplete: 'current-password' },
  { name: 'newPassword', label: 'รหัสผ่านใหม่', autocomplete: 'new-password' },
  { name: 'confirmPassword', label: 'ยืนยันรหัสผ่านใหม่', autocomplete: 'new-password' }
] as const

async function onSubmit(event: FormSubmitEvent<ChangePasswordInput>) {
  errorMessage.value = ''
  loading.value = true
  try {
    const res = await changePassword(event.data)
    await navigateTo(res.redirectTo)
  } catch (e) {
    errorMessage.value = e instanceof Error ? e.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="bg-paper">
    <div class="flex justify-center px-4 py-10 md:py-16">
      <div class="surface w-full max-w-md p-6 sm:p-8">
        <div class="mb-6 space-y-1">
          <h1 class="text-2xl font-medium text-ink">เปลี่ยนรหัสผ่าน</h1>
          <p v-if="user?.mustChangePassword" class="text-sm text-muted">
            เข้าสู่ระบบครั้งแรก กรุณาตั้งรหัสผ่านใหม่ก่อนใช้งาน
          </p>
          <p class="text-sm text-muted">อย่างน้อย {{ minLength }} ตัว และต้องไม่ซ้ำรหัสเดิม</p>
        </div>

        <UAlert
          v-if="errorMessage"
          class="mb-5"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="errorMessage"
          role="alert"
        />

        <UForm :schema="changePasswordSchema" :state="state" class="space-y-5" @submit="onSubmit">
          <UFormField v-for="f in fields" :key="f.name" :label="f.label" :name="f.name">
            <UInput
              v-model="state[f.name]"
              :type="showPassword ? 'text' : 'password'"
              :autocomplete="f.autocomplete"
              size="xl"
              class="w-full"
              :ui="{ base: 'min-h-12 bg-paper-2' }"
            />
          </UFormField>

          <UCheckbox v-model="showPassword" label="แสดงรหัสผ่าน" />

          <UButton
            type="submit"
            label="บันทึกรหัสผ่านใหม่"
            block
            size="xl"
            :loading="loading"
            class="btn-primary min-h-12"
          />
        </UForm>
      </div>
    </div>
  </div>
</template>
