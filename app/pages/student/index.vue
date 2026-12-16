<template>
  <UContainer class="py-10">
    <h1 class="text-2xl font-bold">หน้านักศึกษา</h1>
    <UButton
      to="/student/today"
      label="เขียนบันทึกวันนี้"
      size="xl"
      class="mt-4 min-h-12 rounded-none bg-safety font-bold text-[#111] hover:bg-safety/85"
    />
    <UButton
      to="/student/calendar"
      label="ดูปฏิทินบันทึก"
      size="xl"
      variant="outline"
      color="neutral"
      class="mt-4 ml-2 min-h-12 rounded-none font-bold"
    />
    <UButton
      to="/student/presentation"
      label="สรุปงานพรีเซ็น"
      size="xl"
      variant="outline"
      color="neutral"
      class="mt-4 ml-2 min-h-12 rounded-none font-bold"
    />
    <UButton
      to="/student/slots"
      label="จองรอบพรีเซ็น"
      size="xl"
      variant="outline"
      color="neutral"
      class="mt-4 ml-2 min-h-12 rounded-none font-bold"
    />
  </UContainer>
</template>
