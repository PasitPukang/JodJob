<template>
  <div class="mx-auto max-w-5xl px-4 py-10">
    <h1 class="text-4xl font-normal text-ink">หน้านักศึกษา</h1>
    <ul class="mt-8 grid gap-4 sm:grid-cols-2">
      <li>
        <NuxtLink to="/student/today" class="tile-link bg-mint">
          <span class="tile-icon">
            <UIcon name="i-lucide-pencil-line" class="size-5" aria-hidden="true" />
          </span>
          <span class="flex items-center justify-between text-xl font-medium">
            เขียนบันทึกวันนี้
            <UIcon name="i-lucide-arrow-right" class="tile-arrow size-5" aria-hidden="true" />
          </span>
        </NuxtLink>
      </li>
      <li>
        <NuxtLink to="/student/calendar" class="tile-link bg-peach">
          <span class="tile-icon">
            <UIcon name="i-lucide-calendar-days" class="size-5" aria-hidden="true" />
          </span>
          <span class="flex items-center justify-between text-xl font-medium">
            ดูปฏิทินบันทึก
            <UIcon name="i-lucide-arrow-right" class="tile-arrow size-5" aria-hidden="true" />
          </span>
        </NuxtLink>
      </li>
      <li>
        <NuxtLink to="/student/presentation" class="tile-link bg-lilac">
          <span class="tile-icon">
            <UIcon name="i-lucide-presentation" class="size-5" aria-hidden="true" />
          </span>
          <span class="flex items-center justify-between text-xl font-medium">
            สรุปงานพรีเซ็น
            <UIcon name="i-lucide-arrow-right" class="tile-arrow size-5" aria-hidden="true" />
          </span>
        </NuxtLink>
      </li>
      <li>
        <NuxtLink to="/student/slots" class="tile-link bg-rose">
          <span class="tile-icon">
            <UIcon name="i-lucide-calendar-clock" class="size-5" aria-hidden="true" />
          </span>
          <span class="flex items-center justify-between text-xl font-medium">
            จองรอบพรีเซ็น
            <UIcon name="i-lucide-arrow-right" class="tile-arrow size-5" aria-hidden="true" />
          </span>
        </NuxtLink>
      </li>
      <li>
        <NuxtLink to="/student/report" class="tile-link bg-mint">
          <span class="tile-icon">
            <UIcon name="i-lucide-book-open-text" class="size-5" aria-hidden="true" />
          </span>
          <span class="flex items-center justify-between text-xl font-medium">
            รูปเล่มรายงาน
            <UIcon name="i-lucide-arrow-right" class="tile-arrow size-5" aria-hidden="true" />
          </span>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
