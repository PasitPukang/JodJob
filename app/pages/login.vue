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
  <div class="grid min-h-screen gap-3 bg-paper p-3 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
    <section
      class="flex flex-col justify-end gap-2 rounded-[var(--radius-card)] bg-mint px-6 pt-16 pb-8 text-ink md:p-12"
    >
      <h1 class="text-5xl font-normal md:text-6xl">JodJob</h1>
      <p class="text-lg text-ink-2">จดวันละนาที จนจบฝึกงาน</p>
    </section>

    <div class="flex items-start justify-center px-4 py-8 md:items-center md:py-12">
      <div class="surface w-full max-w-md p-6 sm:p-8">
        <h2 class="mb-6 text-2xl font-medium text-ink">เข้าสู่ระบบ</h2>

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
              :ui="{ base: 'min-h-12 bg-paper-2' }"
            />
          </UFormField>

          <UFormField label="รหัสผ่าน" name="password">
            <UInput
              v-model="state.password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              size="xl"
              class="w-full"
              :ui="{ base: 'min-h-12 bg-paper-2', trailing: 'pe-1' }"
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
            class="btn-primary min-h-12"
          />
        </UForm>
      </div>
    </div>
  </div>
</template>
