<script setup lang="ts">
const { logout } = useAuth()
// session มีทั้งตอนเข้าตรงและตอนรีเฟรช (state ของ useAuth ว่างจนกว่าจะ login ใหม่)
const { user } = useUserSession()
const route = useRoute()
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

// แต่ละบทบาทมีหน้าตาของตัวเอง: สีประจำบทบาท ไอคอน และเมนู (อาจารย์กับแอดมินยังไม่มีหน้าย่อย)
const roleLook = {
  student: {
    label: 'นักศึกษา',
    icon: 'i-lucide-notebook-pen',
    tint: 'bg-mint',
    tabs: [
      { label: 'บันทึกวันนี้', to: '/student/today' },
      { label: 'ปฏิทิน', to: '/student/calendar' }
    ]
  },
  advisor: { label: 'อาจารย์', icon: 'i-lucide-user-check', tint: 'bg-peach', tabs: [] },
  admin: { label: 'แอดมิน', icon: 'i-lucide-shield', tint: 'bg-lilac', tabs: [] },
  superadmin: {
    label: 'ซูเปอร์แอดมิน',
    icon: 'i-lucide-shield-check',
    tint: 'bg-rose',
    tabs: [
      { label: 'แอดมิน', to: '/admin' },
      { label: 'ตั้งค่า', to: '/superadmin/settings' },
      { label: 'วันหยุด', to: '/superadmin/holidays' },
      { label: 'สถานะระบบ', to: '/superadmin/status' }
    ]
  }
} as const
const look = computed(() => (user.value ? roleLook[user.value.role] : null))
</script>

<template>
  <div class="flex min-h-screen flex-col bg-paper">
    <header v-if="user && look" class="z-30 px-3 pt-3 sm:sticky sm:top-0 print:hidden">
      <div
        class="surface mx-auto flex min-h-16 max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 sm:px-4"
      >
        <NuxtLink
          :to="user.role === 'superadmin' ? '/admin' : `/${user.role}`"
          class="inline-flex min-h-11 items-center gap-2 rounded-full pe-2 text-lg font-medium text-ink"
        >
          <span class="grid size-9 place-items-center rounded-full" :class="look.tint">
            <UIcon :name="look.icon" class="size-4" aria-hidden="true" />
          </span>
          JodJob
          <span class="rounded-full px-2.5 py-0.5 text-sm text-ink-2" :class="look.tint">
            {{ look.label }}
          </span>
        </NuxtLink>

        <nav
          v-if="look.tabs.length"
          :aria-label="`เมนู${look.label}`"
          class="order-last w-full sm:order-none sm:w-auto"
        >
          <ul class="flex gap-1">
            <li v-for="t in look.tabs" :key="t.to">
              <NuxtLink
                :to="t.to"
                class="pill-tab"
                :aria-current="route.path === t.to ? 'page' : undefined"
              >
                {{ t.label }}
              </NuxtLink>
            </li>
          </ul>
        </nav>

        <div class="flex items-center gap-2">
          <span class="hidden max-w-40 truncate text-sm text-ink-2 sm:inline">{{ user.name }}</span>
          <UButton
            label="ออกจากระบบ"
            icon="i-lucide-log-out"
            color="neutral"
            variant="soft"
            class="min-h-11 rounded-full px-4"
            :loading="loggingOut"
            @click="onLogout"
          />
        </div>
      </div>
    </header>
    <UAlert
      v-if="maintenance?.enabled && user?.role === 'superadmin'"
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
