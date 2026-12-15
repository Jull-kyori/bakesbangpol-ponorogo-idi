# Indeks Demokrasi Indonesia Kabupaten Ponorogo

Aplikasi mandiri untuk publikasi dan pengelolaan data Indeks Demokrasi Indonesia (IDI) Kabupaten Ponorogo. Aplikasi ini tidak berbagi kode server maupun sesi admin dengan situs Bakesbangpol.

## Menjalankan di Lokal & Cloud Hub

Membutuhkan Node.js 18+ (disarankan Node.js 20 LTS).

```powershell
npm install
Copy-Item .env.example .env
```

Isi `IDI_ADMIN_PASSWORD` pada `.env` (atau melalui menu **Runtime & Environment** di Cloud Hub). Untuk mode `production`, gunakan password acak minimal 16 karakter, HTTPS, dan `COOKIE_SECURE=true`.

Jalankan aplikasi:

```powershell
npm start
```

- **Startup file:** `server.js`
- **Halaman publik:** `/`
- **Panel admin:** `/admin/`

## Penyimpanan Data

- **Mode JSON lokal (default):** Jika variabel MySQL tidak diisi, `data/idi.json` digunakan sebagai data awal, perubahan admin disimpan ke `data/idi-state.json`, dan dokumen diunggah ke `public/uploads/idi/`.
- **Mode MySQL (opsional):** Atur `MYSQL_URL` (atau `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`) pada `.env` atau **Runtime & Environment**. Tabel dibuat otomatis saat pertama kali diakses, atau dapat diimpor manual dari [database/schema.sql](database/schema.sql) dan [database/seed.sql](database/seed.sql). Dokumen unggahan (maks. 5 MB) disimpan di tabel `idi_dokumen` dan disajikan melalui `/api/dokumen/:id`.

## Perintah

- `npm start` — jalankan server.

Jangan commit `.env`, `data/idi-state.json`, file audit, atau dokumen unggahan.
