<script setup lang="ts">
useHead({ title: 'JodJob' })

const links = [
  { label: 'นักศึกษา', to: '/student', icon: 'i-lucide-graduation-cap' },
  { label: 'อาจารย์', to: '/advisor', icon: 'i-lucide-user-check' },
  { label: 'แอดมิน', to: '/admin', icon: 'i-lucide-shield' }
]
</script>

<template>
  <UContainer class="flex min-h-screen flex-col items-center justify-center gap-8 text-center">
    <div class="space-y-2">
      <h1 class="text-5xl font-bold">JodJob</h1>
      <p class="text-lg text-muted">จดวันละนาที จนจบฝึกงาน</p>
    </div>
    <div class="flex flex-wrap justify-center gap-3">
      <UButton
        v-for="link in links"
        :key="link.to"
        :to="link.to"
        :label="link.label"
        :icon="link.icon"
        size="lg"
      />
    </div>
  </UContainer>
</template>
