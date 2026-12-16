<script setup lang="ts">
useHead({ title: 'แอดมิน | JodJob' })

const menu = [
  { to: '/admin/import', label: 'นำเข้ารายชื่อนักศึกษา', hint: 'อัปโหลด CSV สร้างบัญชีนักศึกษา' },
  { to: '/admin/cohorts', label: 'รุ่นและจับคู่อาจารย์', hint: 'สร้างรุ่น จับคู่อาจารย์ที่ปรึกษา' },
  { to: '/admin/companies', label: 'บริษัทที่ฝึกงาน', hint: 'รายชื่อบริษัท ที่อยู่ และพิกัด' },
  { to: '/admin/users', label: 'จัดการผู้ใช้', hint: 'เปิด/ปิดบัญชี และบทบาท' },
  { to: '/admin/audit', label: 'Audit log', hint: 'ดูประวัติการใช้งานระบบ' }
]
</script>

<template>
  <UContainer class="max-w-4xl px-4 py-6">
    <h1 class="mb-6 text-3xl font-extrabold tracking-tight">หน้าแอดมิน</h1>
    <ul class="grid gap-3 sm:grid-cols-2">
      <li v-for="m in menu" :key="m.to">
        <NuxtLink
          :to="m.to"
          class="block min-h-11 border border-concrete p-4 hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span class="block font-bold">{{ m.label }}</span>
          <span class="text-sm text-muted">{{ m.hint }}</span>
        </NuxtLink>
      </li>
    </ul>
    <UButton to="/" label="กลับหน้าแรก" variant="link" class="mt-4 px-0" />
  </UContainer>
</template>
