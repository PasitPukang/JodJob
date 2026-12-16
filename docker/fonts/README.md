# ฟอนต์สำหรับแปลง PDF ใน Docker (RPT-2)

วางไฟล์ฟอนต์ TH Sarabun New 4 ไฟล์ไว้ในโฟลเดอร์นี้ก่อน `docker build`:

- `THSarabunNew.ttf`
- `THSarabunNew Bold.ttf`
- `THSarabunNew Italic.ttf`
- `THSarabunNew BoldItalic.ttf`

หาได้จาก `C:\Windows\Fonts` ของเครื่องที่ติดตั้งไว้แล้ว หรือดาวน์โหลดจากเว็บฟอนต์แห่งชาติของ SIPA/DEPA
ไฟล์ `.ttf` ในโฟลเดอร์นี้ถูก ignore ไม่ขึ้น Git

ถ้าไม่วางฟอนต์ image ยัง build ได้ แต่ PDF จะใช้ Noto Sans Thai แทน ตัวอักษรอ่านได้แต่ขนาดและระยะไม่ตรงกับ Word
ตรวจว่าฟอนต์เข้า image แล้ว: `docker run --rm --entrypoint fc-list jodjob-test | grep -i sarabun`
