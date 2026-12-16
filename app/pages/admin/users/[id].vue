<script setup lang="ts">
import { ROLE_LABEL } from '#shared/schemas/auth'
import {
  STAFF_ROLES,
  type AdminUserItem,
  type ResetPasswordResponse,
  type UserUpdateBody
} from '#shared/schemas/user-admin'
import type { CompanyItem } from '#shared/schemas/company'

useHead({ title: 'รายละเอียดผู้ใช้ | JodJob' })

const route = useRoute()
const url = `/api/admin/users/${route.params.id}`

const { data: user, error, refresh } = await useFetch<AdminUserItem>(url)
const loadError = computed(() =>
  error.value
    ? ((error.value.data as { message?: string } | undefined)?.message ?? 'โหลดข้อมูลไม่สำเร็จ')
    : ''
)

const NO_COMPANY = 'none'
const form = reactive({ name: '', studentCode: '', position: '', companyId: NO_COMPANY })
// ตัวเลือกบริษัท (ADM-5) โหลดฝั่ง client พอ ใช้เฉพาะบัญชีนักศึกษา
const { data: companies } = useFetch<CompanyItem[]>('/api/admin/companies', {
  server: false,
  default: () => []
})
const companyItems = computed(() => [
  { label: 'ไม่ระบุบริษัท', value: NO_COMPANY },
  ...companies.value.map((c) => ({ label: c.name, value: c.id }))
])
watch(
  user,
  (u) => {
    if (!u) return
    form.name = u.name
    form.studentCode = u.studentCode ?? ''
    form.position = u.position ?? ''
    form.companyId = u.companyId ?? NO_COMPANY
  },
  { immediate: true }
)

const busy = ref(false)
const message = ref('')
const errorMessage = ref('')
// รหัสใหม่แสดงครั้งเดียวที่นี่ ไม่เก็บลง storage ปิดหน้าแล้วหายไป
const newPassword = ref('')
const clearPassword = () => (newPassword.value = '')
// ออกจากหน้าหรือเปลี่ยนไปผู้ใช้อื่น ล้างรหัสทิ้ง ไม่ให้ค้างในหน่วยความจำของหน้า
onBeforeRouteLeave(clearPassword)
onBeforeRouteUpdate(clearPassword)
onBeforeUnmount(clearPassword)

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } })?.data?.message ?? fallback
}

async function run(action: () => Promise<void>, done: string, fallback: string) {
  busy.value = true
  message.value = ''
  errorMessage.value = ''
  newPassword.value = ''
  try {
    await action()
    message.value = done
  } catch (e) {
    errorMessage.value = messageOf(e, fallback)
  } finally {
    busy.value = false
  }
}

const isStudent = computed(() => user.value?.role === 'student')
// บัญชี admin/superadmin ปิดใช้งาน/รีเซ็ตรหัส/ปลดล็อกได้เฉพาะซูเปอร์แอดมิน และบัญชีตัวเองทำไม่ได้
// (server ตอบ 403 อยู่แล้ว ซ่อนปุ่มไว้ด้วย)
const { user: me } = useUserSession()
const isSuper = computed(() => me.value?.role === 'superadmin')
const isSelf = computed(() => !!user.value && user.value.id === me.value?.id)
const isProtected = computed(
  () =>
    isSelf.value ||
    (!isSuper.value && (user.value?.role === 'admin' || user.value?.role === 'superadmin'))
)
// เปลี่ยน role (SYS-1) เฉพาะซูเปอร์แอดมิน กับบัญชีที่ไม่ใช่นักศึกษาและไม่ใช่ตัวเอง
const canChangeRole = computed(() => isSuper.value && !isSelf.value && !isStudent.value)
const roleItems = STAFF_ROLES.map((r) => ({ label: ROLE_LABEL[r], value: r }))
const newRole = ref<(typeof STAFF_ROLES)[number]>('admin')
watch(
  user,
  (u) => {
    if (u && u.role !== 'student') newRole.value = u.role
  },
  { immediate: true }
)

function changeRole() {
  if (!confirm(`เปลี่ยน role เป็น ${ROLE_LABEL[newRole.value]}? ผู้ใช้จะถูกออกจากระบบทันที`)) return
  return run(
    async () => {
      user.value = await $fetch<AdminUserItem>(`${url}/role`, {
        method: 'POST',
        body: { role: newRole.value }
      })
    },
    'เปลี่ยน role แล้ว',
    'เปลี่ยน role ไม่สำเร็จ'
  )
}

function save() {
  const body: UserUpdateBody = { name: form.name }
  if (isStudent.value) {
    body.studentCode = form.studentCode
    body.position = form.position
    body.companyId = form.companyId === NO_COMPANY ? null : form.companyId
  }
  return run(
    async () => {
      user.value = await $fetch<AdminUserItem>(url, { method: 'PATCH', body })
    },
    'บันทึกแล้ว',
    'บันทึกไม่สำเร็จ'
  )
}

function toggleActive() {
  const next = !user.value?.isActive
  if (!next && !confirm('ปิดใช้งานบัญชีนี้? ผู้ใช้จะถูกออกจากระบบทันที')) return
  return run(
    async () => {
      user.value = await $fetch<AdminUserItem>(`${url}/active`, {
        method: 'POST',
        body: { isActive: next }
      })
    },
    next ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว',
    'เปลี่ยนสถานะไม่สำเร็จ'
  )
}

function unlock() {
  return run(
    async () => {
      user.value = await $fetch<AdminUserItem>(`${url}/unlock`, { method: 'POST' })
    },
    'ปลดล็อกแล้ว',
    'ปลดล็อกไม่สำเร็จ'
  )
}

async function resetPassword() {
  if (!confirm('รีเซ็ตรหัสผ่าน? รหัสเดิมจะใช้ไม่ได้และผู้ใช้จะถูกออกจากระบบ')) return
  let password = ''
  await run(
    async () => {
      password = (await $fetch<ResetPasswordResponse>(`${url}/reset-password`, { method: 'POST' }))
        .password
    },
    'รีเซ็ตรหัสแล้ว',
    'รีเซ็ตรหัสไม่สำเร็จ'
  )
  newPassword.value = password
  // สถานะ (ต้องเปลี่ยนรหัส/ปลดล็อก) เปลี่ยนแล้ว โหลดใหม่ ถ้าโหลดไม่ได้รหัสยังแสดงอยู่
  if (password) await refresh()
}

const dateTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok'
})
</script>

<template>
  <UContainer class="max-w-3xl px-4 py-6">
    <UButton to="/admin/users" label="กลับรายชื่อผู้ใช้" variant="link" class="px-0" />

    <UAlert
      v-if="loadError"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <template v-if="user">
      <h1 class="mb-1 text-3xl font-extrabold tracking-tight">{{ user.name }}</h1>
      <p class="mb-5 text-muted">
        {{ user.email }} · {{ ROLE_LABEL[user.role] }}
        <span v-if="user.cohortName"> · รุ่น {{ user.cohortName }}</span>
      </p>

      <div class="mb-5 flex flex-wrap gap-2">
        <UBadge v-if="!user.isActive" color="neutral" variant="subtle" label="ปิดใช้งาน" />
        <UBadge v-else color="success" variant="subtle" label="ใช้งาน" />
        <UBadge
          v-if="user.locked"
          color="error"
          variant="subtle"
          :label="`ล็อกถึง ${dateTime.format(new Date(user.lockedUntil!))}`"
        />
        <UBadge
          v-if="user.mustChangePassword"
          color="warning"
          variant="subtle"
          label="ต้องเปลี่ยนรหัสตอนล็อกอิน"
        />
        <UBadge
          v-if="user.failedAttempts > 0"
          color="neutral"
          variant="outline"
          :label="`ใส่รหัสผิด ${user.failedAttempts} ครั้ง`"
        />
      </div>

      <div aria-live="polite">
        <UAlert
          v-if="message"
          class="mb-4"
          color="success"
          variant="subtle"
          icon="i-lucide-check"
          :description="message"
        />
        <UAlert
          v-if="errorMessage"
          class="mb-4"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="errorMessage"
          role="alert"
        />
        <UAlert
          v-if="newPassword"
          class="mb-4"
          color="warning"
          variant="subtle"
          icon="i-lucide-key-round"
          title="รหัสผ่านใหม่ (แสดงครั้งเดียว จดหรือส่งให้ผู้ใช้ตอนนี้)"
        >
          <template #description>
            <code class="select-all font-mono text-lg">{{ newPassword }}</code>
          </template>
          <template #actions>
            <UButton
              label="คัดลอกแล้ว/ปิด"
              color="neutral"
              variant="outline"
              class="min-h-11"
              @click="clearPassword"
            />
          </template>
        </UAlert>
      </div>

      <form class="mb-8 space-y-4" @submit.prevent="save">
        <UFormField label="ชื่อ" name="name" required>
          <UInput v-model="form.name" maxlength="200" class="w-full" />
        </UFormField>
        <template v-if="isStudent">
          <UFormField label="รหัสนักศึกษา" name="studentCode" required>
            <UInput v-model="form.studentCode" maxlength="20" class="w-full" />
          </UFormField>
          <UFormField label="ตำแหน่ง" name="position">
            <UInput v-model="form.position" maxlength="200" class="w-full" />
          </UFormField>
          <UFormField label="บริษัท" name="companyId">
            <USelect v-model="form.companyId" :items="companyItems" class="w-full" />
          </UFormField>
        </template>
        <p class="text-sm text-muted">
          อีเมลแก้ไม่ได้<span v-if="!isSuper"> และ role แก้ได้เฉพาะซูเปอร์แอดมิน</span>
        </p>
        <UButton type="submit" label="บันทึก" class="min-h-11" :loading="busy" :disabled="busy" />
      </form>

      <form
        v-if="canChangeRole"
        class="mb-8 flex flex-wrap items-end gap-3 border-t border-concrete pt-5"
        @submit.prevent="changeRole"
      >
        <UFormField label="Role" name="role">
          <USelect v-model="newRole" :items="roleItems" class="w-48" />
        </UFormField>
        <UButton
          type="submit"
          label="เปลี่ยน role"
          color="warning"
          variant="outline"
          class="min-h-11"
          :disabled="busy || newRole === user.role"
        />
      </form>

      <div class="flex flex-wrap gap-3 border-t border-concrete pt-5">
        <UButton
          v-if="!isProtected && (user.locked || user.failedAttempts > 0)"
          label="ปลดล็อก"
          color="neutral"
          variant="outline"
          class="min-h-11"
          :disabled="busy"
          @click="unlock"
        />
        <template v-if="!isProtected">
          <UButton
            label="รีเซ็ตรหัสผ่าน"
            color="warning"
            variant="outline"
            class="min-h-11"
            :disabled="busy"
            @click="resetPassword"
          />
          <UButton
            :label="user.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'"
            :color="user.isActive ? 'error' : 'success'"
            variant="outline"
            class="min-h-11"
            :disabled="busy"
            @click="toggleActive"
          />
        </template>
      </div>
    </template>
  </UContainer>
</template>
