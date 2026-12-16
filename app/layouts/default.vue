<script setup lang="ts">
const { user, logout } = useAuth()
const { user: sessionUser } = useUserSession()
// SYS-4: เตือนซูเปอร์แอดมินว่าโหมดปิดปรับปรุงเปิดอยู่ (ค่าจาก app/middleware/maintenance.global.ts)
const maintenance = useState<{ enabled: boolean } | null>('maintenance')
const loggingOut = ref(false)

async function onLogout() {
  loggingOut.value = true
  try {
    await logout()
  } finally {
    loggingOut.value = false
    await navigateTo('/login')
  }
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-white text-[#111]">
    <header v-if="user" class="border-b border-concrete print:hidden">
      <div class="mx-auto flex min-h-14 max-w-5xl items-center justify-between gap-3 px-4">
        <NuxtLink to="/" class="text-lg font-bold">JodJob</NuxtLink>
        <div class="flex items-center gap-3">
          <span class="max-w-40 truncate text-sm sm:max-w-none">{{ user.name }}</span>
          <UButton
            label="ออกจากระบบ"
            color="neutral"
            variant="outline"
            class="min-h-11"
            :loading="loggingOut"
            @click="onLogout"
          />
        </div>
      </div>
    </header>
    <UAlert
      v-if="maintenance?.enabled && sessionUser?.role === 'superadmin'"
      color="warning"
      variant="subtle"
      icon="i-lucide-wrench"
      title="โหมดปิดปรับปรุงเปิดอยู่: ผู้ใช้อื่นเข้าใช้งานไม่ได้"
      :actions="[{ label: 'จัดการ', to: '/superadmin/status', variant: 'link' }]"
      class="rounded-none print:hidden"
    />
    <main class="flex-1">
      <slot />
    </main>
  </div>
</template>
