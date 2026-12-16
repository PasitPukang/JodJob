import type { ChangePasswordInput, LoginInput, Role } from '#shared/schemas/auth'

export interface AuthUser {
  id: string
  name: string
  email: string
  role: Role
  mustChangePassword: boolean
}

interface LoginResponse {
  user: AuthUser
  redirectTo: string
}

interface ApiErrorData {
  message?: string
  retryAfterMinutes?: number
}

export function loginErrorMessage(status: number | undefined, data?: ApiErrorData): string {
  if (status === 423) {
    const minutes = data?.retryAfterMinutes
    const base = data?.message ?? 'บัญชีถูกล็อกชั่วคราว'
    return minutes ? `${base} (ลองใหม่ในอีก ${minutes} นาที)` : base
  }
  if (status === 401) return data?.message ?? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
  if (status === 429) return data?.message ?? 'ลองบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'
  if (status === 400) return 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'
  return 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
}

export function useAuth() {
  const user = useState<AuthUser | null>('auth-user', () => null)

  async function fetchMe() {
    try {
      const res = await $fetch<{ user: AuthUser }>('/api/auth/me')
      user.value = res.user
    } catch {
      user.value = null
    }
    return user.value
  }

  async function login(input: LoginInput): Promise<LoginResponse> {
    try {
      const res = await $fetch<LoginResponse>('/api/auth/login', { method: 'POST', body: input })
      user.value = res.user
      await useUserSession().fetch()
      return res
    } catch (e) {
      const err = e as { statusCode?: number; status?: number; data?: ApiErrorData }
      throw new Error(loginErrorMessage(err.statusCode ?? err.status, err.data), { cause: e })
    }
  }

  async function changePassword(input: ChangePasswordInput): Promise<LoginResponse> {
    try {
      const res = await $fetch<LoginResponse>('/api/auth/change-password', {
        method: 'POST',
        body: input
      })
      user.value = res.user
      // ให้ useUserSession (ที่ middleware ใช้) เห็นว่าปลด flag แล้ว
      await useUserSession().fetch()
      return res
    } catch (e) {
      const err = e as { data?: ApiErrorData }
      throw new Error(err.data?.message ?? 'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', {
        cause: e
      })
    }
  }

  async function logout() {
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
    } finally {
      user.value = null
      await useUserSession().fetch()
    }
  }

  return { user, fetchMe, login, changePassword, logout }
}
