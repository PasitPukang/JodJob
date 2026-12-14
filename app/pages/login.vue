<script setup lang="ts">
import { loginSchema, type LoginInput } from '#shared/schemas/auth'
import type { FormSubmitEvent } from '@nuxt/ui'

useHead({ title: 'เข้าสู่ระบบ | JodJob' })

const { login } = useAuth()

const state = reactive({ email: '', password: '' })
const showPassword = ref(false)
const loading = ref(false)
const errorMessage = ref('')

async function onSubmit(event: FormSubmitEvent<LoginInput>) {
  errorMessage.value = ''
  loading.value = true
  try {
    const res = await login(event.data)
    await navigateTo(res.redirectTo)
  } catch (e) {
    errorMessage.value = e instanceof Error ? e.message : 'เข้าสู่ระบบไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-white px-4 py-8">
    <UCard
      class="w-full max-w-sm rounded-none border border-concrete shadow-none"
      :ui="{ root: 'rounded-none ring-0', body: 'p-5 sm:p-8' }"
    >
      <div class="mb-8 space-y-2">
        <h1 class="text-4xl font-extrabold tracking-tight text-[#111]">JodJob</h1>
        <p class="text-sm text-muted">จดวันละนาที จนจบฝึกงาน</p>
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

      <UForm :schema="loginSchema" :state="state" class="space-y-5" @submit="onSubmit">
        <UFormField label="อีเมล" name="email">
          <UInput
            v-model="state.email"
            type="email"
            autocomplete="email"
            inputmode="email"
            placeholder="name@example.com"
            size="xl"
            class="w-full"
            :ui="{ base: 'min-h-11 rounded-none' }"
          />
        </UFormField>

        <UFormField label="รหัสผ่าน" name="password">
          <UInput
            v-model="state.password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="current-password"
            size="xl"
            class="w-full"
            :ui="{ base: 'min-h-11 rounded-none', trailing: 'pe-1' }"
          >
            <template #trailing>
              <UButton
                color="neutral"
                variant="link"
                class="size-11 justify-center"
                :icon="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                :aria-label="showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              />
            </template>
          </UInput>
        </UFormField>

        <UButton
          type="submit"
          label="เข้าสู่ระบบ"
          block
          size="xl"
          :loading="loading"
          class="min-h-12 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85 active:bg-safety/75"
        />
      </UForm>
    </UCard>
  </div>
</template>
