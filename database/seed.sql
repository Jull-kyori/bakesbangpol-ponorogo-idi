-- Data awal (seed) E-IDI Kabupaten Ponorogo untuk PostgreSQL / Supabase
INSERT INTO idi_meta (id, tahun, periode_data, skor_total, sumber_tren) VALUES
  (1, 2026, 2025, 81.06, 'Data historis perlu verifikasi sumber')
ON CONFLICT (id) DO NOTHING;

INSERT INTO idi_aspek (kode, romawi, judul, singkat, deskripsi, skor, ikon, urutan) VALUES
  ('Kebebasan Sipil', 'Aspek I', 'Kebebasan Sipil', 'Kebebasan Sipil', 'Hak berserikat, berkumpul, berpendapat, dan berkeyakinan.', 81.02, 'fa-hands-holding-circle', 1),
  ('Kesetaraan Politik', 'Aspek II', 'Kesetaraan Politik', 'Kesetaraan Politik', 'Kesempatan partisipasi tanpa diskriminasi & layanan dasar.', 82.46, 'fa-scale-balanced', 2),
  ('Lembaga Demokrasi', 'Aspek III', 'Kapasitas Lembaga Demokrasi', 'Kapasitas Lembaga', 'Kinerja DPRD, Yudikatif, Birokrasi, dan Parpol.', 79.72, 'fa-landmark', 3)
ON CONFLICT (kode) DO NOTHING;

INSERT INTO idi_tren (tahun, nilai) VALUES
  (2021, 72.40),
  (2022, 74.10),
  (2023, 75.80),
  (2024, 77.20),
  (2025, 79.50),
  (2026, 81.06)
ON CONFLICT (tahun) DO NOTHING;

INSERT INTO idi_indikator (id, aspek, indikator, catatan, skor, dokumen, dokumen_nama, updated_at) VALUES
  ('idi-2026-01', 'Kebebasan Sipil', 'Terjaminnya kebebasan berkumpul, berserikat, berekspresi, dan berpendapat oleh aparat negara', 'Laporan tidak menemukan publikasi resmi tentang pembatasan melawan hukum oleh aparat atau putusan pelanggaran terkait selama 2025. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 55, 63.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-02', 'Kebebasan Sipil', 'Terjaminnya kebebasan berkumpul, berserikat, berekspresi, dan berpendapat antar masyarakat', 'Laporan tidak menemukan kebijakan yang membatasi hak tersebut; kegiatan organisasi dan penyampaian aspirasi berlangsung. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 55, 63.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-03', 'Kebebasan Sipil', 'Terjaminnya kebebasan berkeyakinan', 'Laporan tidak menemukan laporan ancaman atau kekerasan terhadap kebebasan berkeyakinan di Ponorogo selama 2025. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 55, 63.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-04', 'Kebebasan Sipil', 'Terjaminnya kebebasan berkumpul, berserikat, berekspresi, berpendapat, dan berkeyakinan dalam setiap kebijakan', 'Laporan menyatakan kebijakan daerah berpedoman pada peraturan yang melindungi hak berserikat, berkumpul, berpendapat, dan berkeyakinan. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 55–56, 63.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-05', 'Kebebasan Sipil', 'Terbebas dari hambatan/gangguan dalam penggunaan hak pilih dalam pemilu', 'Tahun data 2025 bukan periode Pemilu/Pilkada. Laporan menyebut indikator tidak dapat dinilai, tetapi mencatat indeks 0 pada tabel perhitungan; angka ini bukan temuan terukur tentang pelanggaran hak pilih. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 56, 61, 63–64.', 0.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-06', 'Kebebasan Sipil', 'Pemenuhan hak-hak pekerja', 'Indeks yang dilaporkan sebesar 84,16%; laporan mengacu pada cakupan kepesertaan BPJS Kesehatan per 1 Juli 2026. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 56, 63–64.', 84.16, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-07', 'Kebebasan Sipil', 'Pers yang bebas dalam menjalankan fungsinya', 'Indeks Kemerdekaan Pers khusus kabupaten belum tersedia; laporan menggunakan nilai Provinsi Jawa Timur sebesar 67,87%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 56, 63–64.', 67.87, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-08', 'Kesetaraan Politik', 'Kesetaraan gender', 'IDG Kabupaten belum dipublikasikan. Laporan menghitung indeks dari 1 dikurangi IKG 0,299, sehingga diperoleh 70,10%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 57, 65.', 70.10, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-09', 'Kesetaraan Politik', 'Partisipasi masyarakat dalam memengaruhi kebijakan publik melalui lembaga perwakilan', 'Laporan menyebut 20 rapat paripurna pada 2025 melibatkan masyarakat; rekapitulasi lengkap hearing dan forum belum tersedia. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 57, 65.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-10', 'Kesetaraan Politik', 'Anti monopoli sumber daya ekonomi', 'Indeks tingkat kabupaten belum tersedia. Laporan menggunakan Indeks Persaingan Usaha Provinsi Jawa Timur 5,14 dari skala 7, setara 73,43%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 57, 65.', 73.43, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-11', 'Kesetaraan Politik', 'Akses warga miskin pada perlindungan dan jaminan sosial', 'Laporan menggunakan persentase penduduk yang memiliki jaminan kesehatan BPJS Kesehatan di Ponorogo pada 2025, sebesar 61,05%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 57, 65.', 61.05, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-12', 'Kesetaraan Politik', 'Kesetaraan kesempatan kerja antar wilayah', 'Tingkat Kesempatan Kerja dihitung sebagai 100% dikurangi Tingkat Pengangguran Terbuka 3,85%, menghasilkan 96,15%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 58, 65.', 96.15, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-13', 'Kesetaraan Politik', 'Akses masyarakat terhadap informasi publik', 'Laporan PPID 2025 mencatat 51 permintaan informasi, tanpa permohonan keberatan maupun penolakan. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 58, 65.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-14', 'Kesetaraan Politik', 'Kesetaraan dalam pelayanan dasar', 'Indeks yang dilaporkan 86,24%, berdasarkan rata-rata akses air minum layak 92,63%, sanitasi layak 88,54%, APM SD/MI 99,48%, SMP/MTs 82,76%, dan SMA/SMK/MA 67,81%. Nilai 86,24% konsisten dengan rata-rata angka tersebut. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 58–59, 65–66.', 86.24, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-15', 'Lembaga Demokrasi', 'Kinerja lembaga legislatif', 'Laporan mencatat 9 Perda disahkan dari 9 Raperda prioritas dalam Propemperda 2025; indeks 100%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 59, 66.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-16', 'Lembaga Demokrasi', 'Kinerja lembaga yudikatif', 'Laporan mencatat 336 putusan dari 399 perkara pada 2025. Tabel perhitungan aspek menggunakan indeks 84,21% (336/399); terdapat angka 84,41% yang berbeda pada uraian laporan. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 59, 66–67.', 84.21, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-17', 'Lembaga Demokrasi', 'Netralitas penyelenggara pemilu', 'Tahun data 2025 bukan periode Pemilu/Pilkada. Laporan menyebut indikator tidak dapat dinilai, tetapi mencatat indeks 0 pada tabel perhitungan; angka ini bukan temuan terukur tentang keberpihakan penyelenggara. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 59, 61, 66–67.', 0.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-18', 'Lembaga Demokrasi', 'Keputusan Pengadilan Tata Usaha Negara (PTUN) terkait kebijakan pejabat pemerintah', 'Laporan tidak menemukan putusan PTUN Surabaya pada 2025 yang menyatakan kebijakan atau keputusan pejabat Pemkab Ponorogo bersalah atau dibatalkan. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 59, 66.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-19', 'Lembaga Demokrasi', 'Jaminan pemerintah daerah terhadap pelestarian lingkungan dan ruang hidup masyarakat', 'Indeks Kualitas Lingkungan Hidup Kabupaten Ponorogo tahun 2025 sebesar 73,73%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 60, 66–67.', 73.73, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-20', 'Lembaga Demokrasi', 'Transparansi anggaran dalam bentuk penyediaan informasi APBD oleh pemerintah', 'Laporan menyatakan dokumen utama APBD 2025, ringkasan APBD, dan LKPD telah dipublikasikan. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 60, 66–67.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-21', 'Lembaga Demokrasi', 'Kinerja birokrasi dalam pelayanan publik', 'Indeks Pelayanan Publik 2025 sebesar 4,59 dari maksimal 5, dengan predikat A (Pelayanan Prima), setara indeks 91,80%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 60, 67.', 91.80, '', '', '2026-10-29T17:07:31.959Z'::timestamptz),
  ('idi-2026-22', 'Lembaga Demokrasi', 'Pendidikan Politik pada Kader Partai Politik', 'Laporan menyebut 53 kegiatan pendidikan politik oleh 9 partai politik pada 2025; indeks 100%. Sumber: Laporan Akhir IDI Ponorogo 2026, hlm. 60–61, 66–67.', 100.00, '', '', '2026-10-29T17:07:31.959Z'::timestamptz)
ON CONFLICT (id) DO NOTHING;
