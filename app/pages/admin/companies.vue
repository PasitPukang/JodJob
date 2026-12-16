<script setup lang="ts">
import { COMPANY_ADDRESS_MAX, COMPANY_NAME_MAX, type CompanyItem } from '#shared/schemas/company'

useHead({ title: 'บริษัทที่ฝึกงาน | JodJob' })

interface ApiError {
  data?: { message?: string; data?: { issues?: Array<{ message: string }> } }
}
// ข้อความ error ของ server (ภาษาไทย) ถ้ามี issues ต่อช่องให้ต่อท้าย
function messageOf(e: unknown, fallback: string) {
  const d = (e as ApiError)?.data
  const issues = d?.data?.issues?.map((i) => i.message).join(', ')
  return issues ? `${d?.message ?? fallback}: ${issues}` : (d?.message ?? fallback)
}

const {
  data: companies,
  error: loadErr,
  refresh
} = await useFetch<CompanyItem[]>('/api/admin/companies', { default: () => [] })
const loadError = computed(() =>
  loadErr.value ? messageOf(loadErr.value, 'โหลดรายชื่อบริษัทไม่สำเร็จ') : ''
)

// พิกัดเก็บเป็นข้อความในฟอร์ม แล้วแปลงเป็นตัวเลขตอนส่ง (ว่าง = ไม่มีพิกัด)
const form = reactive({ name: '', address: '', lat: '', lng: '' })
const editingId = ref<string | null>(null)
const saving = ref(false)
const formError = ref('')

function resetForm() {
  Object.assign(form, { name: '', address: '', lat: '', lng: '' })
  editingId.value = null
  formError.value = ''
}

function startEdit(c: CompanyItem) {
  Object.assign(form, {
    name: c.name,
    address: c.address ?? '',
    lat: c.lat?.toString() ?? '',
    lng: c.lng?.toString() ?? ''
  })
  editingId.value = c.id
  formError.value = ''
}

// ค่าที่ไม่ใช่ตัวเลขส่งไปเป็นข้อความ ให้ server ตอบว่าต้องเป็นตัวเลข (ไม่แปลงเป็น null เงียบๆ)
function toCoord(v: string) {
  if (v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : v
}

async function save() {
  saving.value = true
  formError.value = ''
  try {
    await $fetch(
      editingId.value ? `/api/admin/companies/${editingId.value}` : '/api/admin/companies',
      {
        method: editingId.value ? 'PATCH' : 'POST',
        body: {
          name: form.name,
          address: form.address,
          lat: toCoord(form.lat),
          lng: toCoord(form.lng)
        }
      }
    )
    resetForm()
    await refresh()
  } catch (e) {
    formError.value = messageOf(e, 'บันทึกบริษัทไม่สำเร็จ')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UContainer class="max-w-4xl px-4 py-6">
    <h1 class="mb-2 text-3xl font-extrabold tracking-tight">บริษัทที่ฝึกงาน</h1>
    <p class="mb-6 text-sm text-muted">ผูกนักศึกษากับบริษัทได้ที่หน้ารายละเอียดผู้ใช้</p>

    <UAlert
      v-if="loadError"
      class="mb-5"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="loadError"
      role="alert"
    />

    <form class="mb-3 grid gap-4 sm:grid-cols-2" @submit.prevent="save">
      <UFormField label="ชื่อบริษัท" name="name" required class="sm:col-span-2">
        <UInput v-model="form.name" :maxlength="COMPANY_NAME_MAX" class="w-full" />
      </UFormField>
      <UFormField label="ที่อยู่" name="address" class="sm:col-span-2">
        <UTextarea
          v-model="form.address"
          :maxlength="COMPANY_ADDRESS_MAX"
          :rows="2"
          class="w-full"
        />
      </UFormField>
      <UFormField label="ละติจูด" name="lat" hint="เช่น 13.7563">
        <UInput v-model="form.lat" inputmode="decimal" class="w-full" />
      </UFormField>
      <UFormField label="ลองจิจูด" name="lng" hint="เช่น 100.5018">
        <UInput v-model="form.lng" inputmode="decimal" class="w-full" />
      </UFormField>
      <div class="flex flex-wrap gap-3 sm:col-span-2">
        <UButton
          type="submit"
          :label="editingId ? 'บันทึกการแก้ไข' : 'เพิ่มบริษัท'"
          class="min-h-11"
          :loading="saving"
          :disabled="saving || !form.name.trim()"
        />
        <UButton
          v-if="editingId"
          label="ยกเลิก"
          color="neutral"
          variant="outline"
          class="min-h-11"
          @click="resetForm"
        />
      </div>
    </form>

    <UAlert
      v-if="formError"
      class="mb-3"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="formError"
      role="alert"
    />

    <div class="mt-6 overflow-x-auto border border-concrete">
      <table class="w-full min-w-120 text-left text-sm">
        <thead class="border-b border-concrete bg-elevated">
          <tr>
            <th class="px-3 py-2 font-semibold">ชื่อบริษัท</th>
            <th class="px-3 py-2 font-semibold">ที่อยู่</th>
            <th class="px-3 py-2 font-semibold">พิกัด</th>
            <th class="px-3 py-2 font-semibold">นักศึกษา</th>
            <th class="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in companies" :key="c.id" class="border-b border-concrete align-top">
            <td class="px-3 py-2 font-semibold">{{ c.name }}</td>
            <td class="px-3 py-2">{{ c.address ?? '-' }}</td>
            <td class="whitespace-nowrap px-3 py-2 tabular-nums">
              {{ c.lat !== null ? `${c.lat}, ${c.lng}` : '-' }}
            </td>
            <td class="px-3 py-2">{{ c.studentCount }}</td>
            <td class="px-3 py-2 text-right">
              <UButton
                label="แก้ไข"
                size="sm"
                color="neutral"
                variant="outline"
                :aria-label="`แก้ไขบริษัท ${c.name}`"
                @click="startEdit(c)"
              />
            </td>
          </tr>
          <tr v-if="!companies.length">
            <td colspan="5" class="px-3 py-6 text-center text-muted">ยังไม่มีบริษัท</td>
          </tr>
        </tbody>
      </table>
    </div>
  </UContainer>
</template>
