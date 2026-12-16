<script setup lang="ts">
// หน้าแรกไม่มีให้เลือกบทบาท: ล็อกอินแล้วไปหน้าของบทบาทตัวเอง ยังไม่ล็อกอินไปหน้า login
definePageMeta({
  middleware: () => {
    const { user } = useUserSession()
    return navigateTo(user.value ? `/${user.value.role}` : '/login', { replace: true })
  }
})
</script>

<template>
  <div />
</template>
