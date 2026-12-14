# ตัวแปลง .docx → PDF ด้วย LibreOffice พร้อมฟอนต์ไทย (ใช้ซ้ำในระบบจริงสตอรี่ RPT-2)
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-writer-nogui fonts-thai-tlwg fontconfig \
 && rm -rf /var/lib/apt/lists/*
# วางไฟล์ THSarabunNew*.ttf ไว้ในโฟลเดอร์ fonts/ ก่อน build (ไม่ commit ขึ้น Git)
COPY fonts/ /usr/share/fonts/truetype/thsarabun/
RUN fc-cache -f
WORKDIR /data
ENTRYPOINT ["soffice", "--headless", "--convert-to", "pdf", "--outdir", "/data/out"]
