# API ดู audit log (ADM-3)

สัญญา API ระหว่างหน้า `/admin/audit` กับ server ห้ามเปลี่ยนรูปแบบโดยไม่แก้เอกสารนี้และแจ้งทีม Frontend

- Zod schema: `auditQuerySchema` และชนิดข้อมูล (`AuditLogItem`, `AuditLogPage`) อยู่ที่ `shared/schemas/audit.ts`
- **มีแค่ GET** ไม่มี API แก้หรือลบ `audit_logs` เพิ่มได้อย่างเดียว (trigger ในฐานข้อมูลกัน UPDATE/DELETE)
- เรียกได้เฉพาะ `admin` (`requireRole(event, 'admin')`)

## GET `/api/admin/audit-logs`

เรียงใหม่สุดก่อน (`created_at` แล้วตามด้วย `id`)

Query string ตรวจด้วย `auditQuerySchema` (ทุกตัวไม่บังคับ):

| ชื่อ     | ชนิด   | เงื่อนไข                                                                  |
| -------- | ------ | ------------------------------------------------------------------------- |
| `action` | string | ตรงกันทั้งค่า เช่น `login_failed` ยาว 1–100 ตัว (ไม่จำกัดเฉพาะค่าที่หน้าเว็บมีให้เลือก) |
| `from`   | date   | `YYYY-MM-DD` ตามเวลาไทย รวมวันนี้                                          |
| `to`     | date   | `YYYY-MM-DD` ตามเวลาไทย รวมวันนี้ ต้องไม่ก่อน `from`                         |
| `page`   | int    | 1–1000 (ค่าเริ่มต้น 1)                                                      |
| `limit`  | int    | 1–100 (ค่าเริ่มต้น 50)                                                      |

การตอบกลับ:

| status | body                                                                   | เมื่อไร                       |
| ------ | ---------------------------------------------------------------------- | ----------------------------- |
| 200    | `AuditLogPage`                                                         | สำเร็จ                         |
| 400    | `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues: [{ path, message }] } }` | query ไม่ผ่าน `auditQuerySchema` |
| 401    | `{ message: 'กรุณาเข้าสู่ระบบ' }`                                        | ยังไม่ล็อกอิน                   |
| 403    | `{ message: 'ไม่มีสิทธิ์เข้าถึง' }`                                      | ไม่ใช่แอดมิน หรือยังไม่เปลี่ยนรหัสครั้งแรก |

```ts
{
  items: [
    {
      id: string, // uuid
      createdAt: string, // ISO 8601 (UTC)
      action: string,
      actorId: string | null,
      actorName: string | null, // จากตาราง users (null ถ้าไม่มีผู้ทำ เช่นอีเมลที่ไม่มีในระบบ)
      actorEmail: string | null,
      // login_failed, account_locked: actorId คือบัญชีที่ถูกลองล็อกอิน ไม่ใช่คนลงมือ
      targetType: string | null,
      targetId: string | null,
      detail: Record<string, unknown> | null,
      ip: string | null
    }
  ],
  total: number, // จำนวนทั้งหมดที่ตรงตัวกรอง
  page: number,
  limit: number
}
```

ข้อควรรู้ (server ปิดบัง `detail` ก่อนส่ง ค่าเต็มยังอยู่ในฐานข้อมูลแต่ไม่ถูกส่งออกทาง API นี้):

- key ใน `detail` ที่ชื่อมีคำว่า `session`, `token`, `password`, `secret`, `hash` หรือ `cookie` (ไม่สนตัวพิมพ์ ไล่ลึกใน object/array ซ้อน) เหลือ 4 ตัวแรกตามด้วย `***` เช่น `sessionId` ของ `login_success` และ `logout` ในแถวเก่า (ตั้งแต่ QA-2 เก็บเป็น `sessionRef` ซึ่งเป็น hash สั้นอยู่แล้ว) ถ้าค่าไม่ใช่ string เป็น `***`
- `detail.email` ของ `login_failed` คือสิ่งที่พิมพ์ในช่องอีเมล ซึ่งอาจเป็นรหัสผ่านที่พิมพ์ผิดช่อง เหลือ 2 ตัวแรกตามด้วย `***` (เช่น `ab***`)
