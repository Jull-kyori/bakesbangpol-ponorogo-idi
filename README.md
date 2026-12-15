# Indeks Demokrasi Indonesia Kabupaten Ponorogo

Aplikasi mandiri untuk publikasi dan pengelolaan data Indeks Demokrasi Indonesia (IDI) Kabupaten Ponorogo. Aplikasi ini tidak berbagi kode server maupun sesi admin dengan situs Bakesbangpol.

## Menjalankan lokal

Membutuhkan Node.js 18+.

```powershell
npm install
Copy-Item .env.example .env
```

Isi `IDI_ADMIN_PASSWORD` dan `SESSION_SECRET` pada `.env`. Untuk produksi, gunakan password acak minimal 16 karakter, HTTPS, dan `COOKIE_SECURE=true`.

Jalankan aplikasi:

```powershell
npm start
```

Situs tersedia di `http://localhost:3100/`; panel pengelola di `http://localhost:3100/admin/`.

## Penyimpanan data (MySQL & JSON lokal)

- **Mode MySQL (disarankan untuk Vercel / produksi):** Atur `MYSQL_URL` (atau `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, serta `MYSQL_SSL=true` jika perlu) pada `.env` atau Environment Variables Vercel. Tabel akan dibuat otomatis saat pertama kali diakses, atau Anda dapat mengimpor [database/schema.sql](database/schema.sql) dan [database/seed.sql](database/seed.sql) secara manual. Dokumen unggahan (maks. 5 MB) disimpan di tabel `idi_dokumen` dan disajikan melalui `/api/dokumen/:id`.
- **Mode JSON lokal (tanpa MySQL):** `data/idi.json` adalah data awal yang dilacak Git dan tidak diubah oleh aplikasi. Perubahan admin disimpan ke `data/idi-state.json` dan dokumen diunggah ke `public/uploads/idi/`.

## Perintah

- `npm start` — jalankan server.

Jangan commit `.env`, `data/idi-state.json`, file audit, atau dokumen unggahan.
