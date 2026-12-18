# Indeks Demokrasi Indonesia Kabupaten Ponorogo

Aplikasi mandiri untuk publikasi dan pengelolaan data Indeks Demokrasi Indonesia (IDI) Kabupaten Ponorogo. Aplikasi ini tidak berbagi kode server maupun sesi admin dengan situs Bakesbangpol.

## Menjalankan Lokal

Membutuhkan Node.js 18+.

```powershell
npm install
Copy-Item .env.example .env
```

Isi `IDI_ADMIN_PASSWORD` pada `.env`. Untuk produksi, gunakan password acak minimal 16 karakter, HTTPS, dan `COOKIE_SECURE=true`.

Jalankan aplikasi:

```powershell
npm start
```

Situs tersedia di `http://localhost:3100/`; panel pengelola di `http://localhost:3100/admin/`.

## Deploy ke Vercel + Supabase (PostgreSQL)

1. Buat project di **Supabase**, lalu salin **Connection String (URI)** (disarankan mode **Transaction Pooler** port `6543`).
2. Di **Vercel → Project Settings → Environment Variables**, tambahkan:
   - `DATABASE_URL` — Connection String URI dari Supabase
   - `IDI_ADMIN_PASSWORD` — password admin (minimal 16 karakter jika `NODE_ENV=production`)
   - `SESSION_SECRET` — string acak minimal 32 karakter *(opsional)*
   - `COOKIE_SECURE` = `true`
   - `NODE_ENV` = `production` *(atau `development`)*
3. Deploy lewat Vercel. Tabel PostgreSQL dan 22 data awal dari `data/idi.json` akan dibuat otomatis saat pertama kali diakses *(atau bisa diimpor manual lewat Supabase SQL Editor menggunakan [database/schema.sql](database/schema.sql) dan [database/seed.sql](database/seed.sql))*. Dokumen unggahan (maks. 5 MB) disimpan di tabel `idi_dokumen` dan disajikan melalui `/api/dokumen/:id`.

## Portal instansi (contoh Dukcapil)

Contoh alur pengumpulan tersedia untuk Dukcapil, Bappeda, Diskominfo, Dinsos, dan Dinas Pendidikan melalui `/instansi/{kode}`. Admin membuka atau mengunci sesi masing-masing dari panel admin. Setiap kunci dikonfigurasi melalui environment variable masing-masing; instansi hanya dapat mengubah skor dan catatan indikator, sedangkan master indikator tetap dikelola Bakesbangpol. Atur semua `*_SESSION_OPEN=false` sebagai kondisi awal yang aman.

## Mode Lokal Tanpa Database

Jika `DATABASE_URL` tidak diisi, aplikasi otomatis memakai `data/idi.json` sebagai data awal, menyimpan perubahan ke `data/idi-state.json`, dan mengunggah dokumen ke `public/uploads/idi/`.

Jangan commit `.env`, `data/idi-state.json`, file audit, atau dokumen unggahan.
