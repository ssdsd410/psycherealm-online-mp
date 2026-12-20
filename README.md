# PsycheRealm Online — Multiplayer Civilization Simulator

## โครงสร้างไฟล์
- `index.html` — หน้าเว็บเกม (เปิดผ่าน GitHub Pages ได้ และชี้ `SERVER_URL` ไปยัง Render)
- `render.yaml` — คอนฟิก Web Service สำหรับ Render.com
- `server/package.json` — แพ็กเกจฝั่งเซิร์ฟเวอร์ (`express`, `socket.io`, `cors`)
- `server/server.js` — ลูปจำลองโลก, บอท, ประเทศ, สงคราม, ลัทธิ, ครอบครัว, ระบบล็อกตัวตนถาวร และบันทึก `data/world.json`

## วิธีใช้งาน
1. อัปโหลดไฟล์ทั้งหมดขึ้น GitHub Repo
2. บน Render.com ใช้ Web Service ที่ตั้ง:
   - **Root Directory:** `server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. เปิด GitHub Pages ชี้ไปที่ `index.html` (ตั้ง `SERVER_URL` เป็น `https://psycherealm-online-mp-1.onrender.com`)
