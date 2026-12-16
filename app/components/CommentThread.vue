<script setup lang="ts">
import {
  MAX_COMMENT,
  commentBodySchema,
  type Comment,
  type CommentsResponse
} from '#shared/schemas/comment'

// เธรดคอมเมนต์ใต้บันทึก (ADV-2) endpoint = .../logs/:date/comments ของนักศึกษาหรืออาจารย์
// โหลดเธรด = เปิดอ่านแล้ว server อัปเดต last_seen ให้ คอมเมนต์ใหม่ของอีกฝ่ายมีป้าย "ใหม่"
const props = defineProps<{ endpoint: string }>()
const emit = defineEmits<{ seen: [] }>()

const comments = ref<Comment[]>([])
const loading = ref(true)
const sending = ref(false)
const errorMessage = ref('')
const draft = ref('')
const newCount = computed(() => comments.value.filter((c) => c.isNew).length)

function messageOf(e: unknown, fallback: string) {
  return (e as { data?: { message?: string } } | null)?.data?.message ?? fallback
}

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    comments.value = (await $fetch<CommentsResponse>(props.endpoint)).comments
    emit('seen')
  } catch (e) {
    errorMessage.value = messageOf(e, 'โหลดคอมเมนต์ไม่สำเร็จ')
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(() => props.endpoint, load)

async function send() {
  const parsed = commentBodySchema.safeParse({ body: draft.value })
  if (!parsed.success) {
    errorMessage.value = parsed.error.issues[0]!.message
    return
  }
  errorMessage.value = ''
  sending.value = true
  try {
    const res = await $fetch<{ comment: Comment }>(props.endpoint, {
      method: 'POST',
      body: parsed.data
    })
    comments.value = [...comments.value, res.comment]
    draft.value = ''
  } catch (e) {
    errorMessage.value = messageOf(e, 'ส่งคอมเมนต์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
  } finally {
    sending.value = false
  }
}

const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Bangkok'
  })
</script>

<template>
  <section class="space-y-3" aria-labelledby="comments-heading">
    <h2 id="comments-heading" class="flex items-center gap-2 text-lg font-bold">
      คอมเมนต์
      <UBadge v-if="newCount" :label="`ใหม่ ${newCount}`" color="error" variant="solid" />
    </h2>

    <p v-if="loading" class="text-sm text-muted">กำลังโหลด…</p>
    <p v-else-if="!comments.length" class="text-sm text-muted">ยังไม่มีคอมเมนต์</p>
    <ul v-else class="space-y-2" aria-live="polite">
      <li
        v-for="c in comments"
        :key="c.id"
        class="p-3"
        :class="c.isNew ? 'border-l-4 border-error bg-error/5' : 'bg-elevated'"
      >
        <p class="mb-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          <span class="font-bold text-default">{{ c.mine ? 'คุณ' : c.authorName }}</span>
          <span>{{ c.authorRole === 'advisor' ? 'อาจารย์' : 'นักศึกษา' }}</span>
          <time :datetime="c.createdAt">{{ timeLabel(c.createdAt) }}</time>
          <UBadge v-if="c.isNew" label="ใหม่" color="error" variant="subtle" size="sm" />
        </p>
        <p class="whitespace-pre-wrap break-words">{{ c.body }}</p>
      </li>
    </ul>

    <UAlert
      v-if="errorMessage"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="errorMessage"
      role="alert"
    />

    <form class="space-y-2" @submit.prevent="send">
      <label for="comment-draft" class="sr-only">เขียนคอมเมนต์</label>
      <UTextarea
        id="comment-draft"
        v-model="draft"
        :maxlength="MAX_COMMENT"
        :rows="2"
        autoresize
        placeholder="เขียนคอมเมนต์"
        class="w-full"
        :ui="{ base: 'rounded-none' }"
      />
      <UButton
        type="submit"
        label="ส่ง"
        icon="i-lucide-send"
        :loading="sending"
        :disabled="loading"
        class="min-h-11 rounded-none"
      />
    </form>
  </section>
</template>
