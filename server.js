'use strict';
const express = require('express');
const multer = require('multer');
const { Pool } = require('pg');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (match && !(match[1] in process.env)) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
}

const PORT = Number(process.env.PORT || 3100);
const ADMIN_PASSWORD = process.env.IDI_ADMIN_PASSWORD || '';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const IS_VERCEL = process.env.VERCEL === '1';
const SESSION_MS = 8 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(`idi-session:${ADMIN_PASSWORD}`).digest('hex');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const SOURCE_DATA_FILE = path.join(DATA_DIR, 'idi.json');
const STATE_FILE = path.join(DATA_DIR, 'idi-state.json');
const LEGACY_AUDIT_FILE = path.join(DATA_DIR, 'idi-audit.log');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads', 'idi');
const ASPECTS = new Set(['Kebebasan Sipil', 'Kesetaraan Politik', 'Lembaga Demokrasi']);
const INSTANCE_DEFINITIONS = {
  dukcapil: { nama: 'Dinas Kependudukan dan Pencatatan Sipil', envKey: 'IDI_DUKCAPIL_KEY', envOpen: 'IDI_DUKCAPIL_SESSION_OPEN' },
  bappeda: { nama: 'Badan Perencanaan Pembangunan Daerah', envKey: 'IDI_BAPPEDA_KEY', envOpen: 'IDI_BAPPEDA_SESSION_OPEN' },
  diskominfo: { nama: 'Dinas Komunikasi dan Informatika', envKey: 'IDI_DISKOMINFO_KEY', envOpen: 'IDI_DISKOMINFO_SESSION_OPEN' },
  dinsos: { nama: 'Dinas Sosial', envKey: 'IDI_DINSOS_KEY', envOpen: 'IDI_DINSOS_SESSION_OPEN' },
  disdik: { nama: 'Dinas Pendidikan', envKey: 'IDI_DISDIK_KEY', envOpen: 'IDI_DISDIK_SESSION_OPEN' }
};
const INSTANCE_ACCESS = new Map(Object.entries(INSTANCE_DEFINITIONS).map(([kode, definition]) => [kode, {
  ...definition,
  password: process.env[definition.envKey] || '',
  sessionOpen: process.env[definition.envOpen] === 'true'
}]));
const DUKCAPIL_PASSWORD = INSTANCE_ACCESS.get('dukcapil').password;
const DUKCAPIL_NAME = INSTANCE_ACCESS.get('dukcapil').nama;
let dukcapilSessionOpen = INSTANCE_ACCESS.get('dukcapil').sessionOpen;
const INSTANCE_ACTIVITY = new Map(Object.keys(INSTANCE_DEFINITIONS).map((kode) => [kode, { lastLoginAt: null, lastActivityAt: null }]));
function isInstanceConfigured(instance) {
  return Boolean(instance && instance.password && !instance.password.startsWith('ganti_dengan_'));
}

const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const USE_PG = Boolean(DATABASE_URL);

const loginAttempts = new Map();
const loginWindows = new Map();
let writeQueue = Promise.resolve();
let pgPool = null;
let pgInitPromise = null;

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('PORT harus berupa angka antara 1 dan 65535.');
if (IS_PRODUCTION) {
  if (ADMIN_PASSWORD.length < 16 || ADMIN_PASSWORD.startsWith('ganti_dengan_')) {
    throw new Error('Production requires IDI_ADMIN_PASSWORD with at least 16 characters.');
  }
  if (process.env.COOKIE_SECURE !== 'true' && !IS_VERCEL) {
    throw new Error('Production requires COOKIE_SECURE=true behind HTTPS.');
  }
  for (const [kode, instance] of INSTANCE_ACCESS) {
    if (!isInstanceConfigured(instance) || instance.password.length < 16) throw new Error(`Production requires ${instance.envKey} with at least 16 characters.`);
  }
}
if (!ADMIN_PASSWORD) console.warn('[Peringatan] IDI_ADMIN_PASSWORD belum diatur; login admin dinonaktifkan.');
for (const [kode, instance] of INSTANCE_ACCESS) {
  if (!isInstanceConfigured(instance)) console.warn(`[Peringatan] ${instance.envKey} belum diatur atau masih placeholder; login ${instance.nama} dinonaktifkan.`);
}
if (IS_VERCEL && !USE_PG) {
  console.warn('[Peringatan] Berjalan di Vercel tanpa DATABASE_URL (Supabase). Penulisan data tidak akan tersimpan.');
}

if (!USE_PG && !IS_VERCEL) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function validateDataset(data) {
  if (
    !data || !Number.isInteger(data.tahun) || !Number.isInteger(data.periodeData) ||
    !Array.isArray(data.aspek) || !Array.isArray(data.tren) || !Array.isArray(data.indikator) ||
    data.aspek.length === 0 || data.indikator.length === 0
  ) {
    throw new Error('File data E-IDI harus memiliki tahun, periode, aspek, tren, dan indikator yang valid.');
  }
  const aspectCodes = new Set(data.aspek.map((aspect) => aspect.kode));
  if (data.indikator.some((item) => !item.id || !aspectCodes.has(item.aspek))) {
    throw new Error('Setiap indikator harus memiliki ID dan mengacu ke aspek yang tersedia.');
  }
  return data;
}

function readLegacyAudit() {
  if (!fs.existsSync(LEGACY_AUDIT_FILE)) return [];
  return fs.readFileSync(LEGACY_AUDIT_FILE, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => {
    const [occurredAt, actorIp, action, ...detail] = line.split('\t');
    if (!occurredAt || !['TAMBAH', 'UBAH', 'HAPUS'].includes(action) || !detail.length) {
      throw new Error('Format log audit E-IDI lama tidak valid.');
    }
    if (Number.isNaN(Date.parse(occurredAt))) throw new Error('Waktu pada log audit E-IDI lama tidak valid.');
    return { occurredAt, actorIp: actorIp || '', action, detail: detail.join(' ') };
  });
}

function readAppState() {
  if (!USE_PG && fs.existsSync(STATE_FILE)) {
    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    validateDataset(state.dataset);
    if (!Array.isArray(state.audit)) throw new Error('Riwayat audit E-IDI tidak valid.');
    return state;
  }
  return {
    dataset: validateDataset(JSON.parse(fs.readFileSync(SOURCE_DATA_FILE, 'utf8'))),
    audit: USE_PG ? [] : readLegacyAudit()
  };
}

let appState = USE_PG ? null : readAppState();

function getPgPool() {
  if (pgPool) return pgPool;
  pgPool = new Pool({
    connectionString: DATABASE_URL,
    max: 5,
    ssl: process.env.PG_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
  return pgPool;
}

async function ensurePgReady() {
  if (!USE_PG) return null;
  if (pgInitPromise) return pgInitPromise;

  pgInitPromise = (async () => {
    const pool = getPgPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS idi_meta (
        id SMALLINT PRIMARY KEY DEFAULT 1,
        tahun SMALLINT NOT NULL,
        periode_data SMALLINT NOT NULL,
        skor_total NUMERIC(5,2) NOT NULL,
        sumber_tren VARCHAR(255) NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS idi_instansi_akses (
        kode VARCHAR(50) PRIMARY KEY,
        nama VARCHAR(200) NOT NULL,
        sesi_terbuka BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS idi_aspek (
        kode VARCHAR(50) PRIMARY KEY,
        romawi VARCHAR(20) NOT NULL,
        judul VARCHAR(100) NOT NULL,
        singkat VARCHAR(100) NOT NULL,
        deskripsi VARCHAR(255) NOT NULL,
        skor NUMERIC(5,2) NOT NULL,
        ikon VARCHAR(60) NOT NULL,
        urutan SMALLINT NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS idi_tren (
        tahun SMALLINT PRIMARY KEY,
        nilai NUMERIC(5,2) NOT NULL
      );
      CREATE TABLE IF NOT EXISTS idi_indikator (
        id VARCHAR(32) PRIMARY KEY,
        aspek VARCHAR(50) NOT NULL REFERENCES idi_aspek(kode) ON UPDATE CASCADE ON DELETE RESTRICT,
        indikator VARCHAR(200) NOT NULL,
        catatan TEXT NOT NULL DEFAULT '',
        skor NUMERIC(5,2) NOT NULL,
        dokumen VARCHAR(255) NOT NULL DEFAULT '',
        dokumen_nama VARCHAR(120) NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_idi_indikator_aspek ON idi_indikator(aspek);
      CREATE INDEX IF NOT EXISTS idx_idi_indikator_updated ON idi_indikator(updated_at DESC);
      CREATE TABLE IF NOT EXISTS idi_dokumen (
        id VARCHAR(32) PRIMARY KEY,
        mime_type VARCHAR(64) NOT NULL,
        filename VARCHAR(120) NOT NULL,
        data BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS idi_audit (
        id BIGSERIAL PRIMARY KEY,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        actor_ip VARCHAR(64) NOT NULL DEFAULT '',
        action VARCHAR(16) NOT NULL CHECK (action IN ('TAMBAH', 'UBAH', 'HAPUS')),
        detail VARCHAR(500) NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_idi_audit_occurred ON idi_audit(occurred_at DESC);
    `);
    for (const [kode, instance] of INSTANCE_ACCESS) {
      await pool.query(
        'INSERT INTO idi_instansi_akses (kode, nama, sesi_terbuka) VALUES ($1, $2, $3) ON CONFLICT (kode) DO NOTHING',
        [kode, instance.nama, instance.sessionOpen]
      );
    }

    const metaRes = await pool.query('SELECT id FROM idi_meta LIMIT 1');
    if (metaRes.rows.length === 0) {
      const seed = validateDataset(JSON.parse(fs.readFileSync(SOURCE_DATA_FILE, 'utf8')));
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'INSERT INTO idi_meta (id, tahun, periode_data, skor_total, sumber_tren) VALUES (1, $1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
          [seed.tahun, seed.periodeData, seed.skorTotal, seed.sumberTren || '']
        );
        for (let i = 0; i < seed.aspek.length; i++) {
          const a = seed.aspek[i];
          await client.query(
            'INSERT INTO idi_aspek (kode, romawi, judul, singkat, deskripsi, skor, ikon, urutan) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (kode) DO NOTHING',
            [a.kode, a.romawi, a.judul, a.singkat, a.deskripsi, a.skor, a.ikon, i + 1]
          );
        }
        for (const t of seed.tren) {
          await client.query(
            'INSERT INTO idi_tren (tahun, nilai) VALUES ($1, $2) ON CONFLICT (tahun) DO NOTHING',
            [t.tahun, t.nilai]
          );
        }
        for (const item of seed.indikator) {
          await client.query(
            'INSERT INTO idi_indikator (id, aspek, indikator, catatan, skor, dokumen, dokumen_nama, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING',
            [item.id, item.aspek, item.indikator, item.catatan || '', item.skor, item.dokumen || '', item.dokumenNama || '', item.updatedAt || new Date().toISOString()]
          );
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    return pool;
  })().catch((err) => {
    pgInitPromise = null;
    throw err;
  });

  return pgInitPromise;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function withComputedScores(dataset) {
  const byAspect = new Map();
  for (const item of dataset.indikator) {
    if (!byAspect.has(item.aspek)) byAspect.set(item.aspek, []);
    byAspect.get(item.aspek).push(Number(item.skor) || 0);
  }
  const aspek = dataset.aspek.map((a) => {
    const scores = byAspect.get(a.kode) || [];
    const avg = scores.length ? round2(scores.reduce((sum, v) => sum + v, 0) / scores.length) : 0;
    return { ...a, skor: avg };
  });
  const activeAspects = aspek.filter((a) => (byAspect.get(a.kode) || []).length > 0);
  // Skor total mengikuti angka resmi pada laporan. Rata-rata skor aspek yang
  // sudah dibulatkan dapat menghasilkan selisih 0,01 (81,07 vs 81,06).
  const computedTotal = activeAspects.length
    ? round2(activeAspects.reduce((sum, a) => sum + a.skor, 0) / activeAspects.length)
    : 0;
  const declaredTotal = Number(dataset.skorTotal);
  const skorTotal = Number.isFinite(declaredTotal) ? round2(declaredTotal) : computedTotal;
  const tren = dataset.tren.map((t) =>
    Number(t.tahun) === Number(dataset.tahun) ? { ...t, nilai: skorTotal } : t
  );
  return { ...dataset, skorTotal, aspek, tren };
}

async function getDataset() {
  if (!USE_PG) return withComputedScores(appState.dataset);
  const pool = await ensurePgReady();
  const [metaRes, aspekRes, trenRes, indikatorRes] = await Promise.all([
    pool.query('SELECT tahun, periode_data, skor_total, sumber_tren FROM idi_meta WHERE id = 1'),
    pool.query('SELECT kode, romawi, judul, singkat, deskripsi, skor, ikon FROM idi_aspek ORDER BY urutan ASC, kode ASC'),
    pool.query('SELECT tahun, nilai FROM idi_tren ORDER BY tahun ASC'),
    pool.query('SELECT id, aspek, indikator, catatan, skor, dokumen, dokumen_nama, updated_at FROM idi_indikator ORDER BY updated_at DESC')
  ]);
  const meta = metaRes.rows[0] || { tahun: 2026, periode_data: 2025, skor_total: 0, sumber_tren: '' };
  return withComputedScores({
    tahun: Number(meta.tahun),
    periodeData: Number(meta.periode_data),
    skorTotal: Number(meta.skor_total),
    sumberTren: meta.sumber_tren || '',
    aspek: aspekRes.rows.map((a) => ({
      kode: a.kode,
      romawi: a.romawi,
      judul: a.judul,
      singkat: a.singkat,
      deskripsi: a.deskripsi,
      skor: Number(a.skor),
      ikon: a.ikon
    })),
    tren: trenRes.rows.map((t) => ({
      tahun: Number(t.tahun),
      nilai: Number(t.nilai)
    })),
    indikator: indikatorRes.rows.map((item) => ({
      id: item.id,
      aspek: item.aspek,
      indikator: item.indikator,
      catatan: item.catatan || '',
      skor: Number(item.skor),
      dokumen: item.dokumen || '',
      dokumenNama: item.dokumen_nama || '',
      updatedAt: new Date(item.updated_at).toISOString()
    }))
  });
}

async function persistAppState(state) {
  const temporaryFile = `${STATE_FILE}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fs.promises.writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, { flag: 'wx' });
    await fs.promises.rename(temporaryFile, STATE_FILE);
  } catch (error) {
    try {
      await fs.promises.unlink(temporaryFile);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') console.error(`[Penyimpanan E-IDI] ${cleanupError.message}`);
    }
    throw error;
  }
}

function mutateDataset(req, action, detail, update) {
  const operation = writeQueue.then(async () => {
    const nextState = structuredClone(appState);
    const result = update(nextState.dataset);
    nextState.audit.push({
      occurredAt: new Date().toISOString(),
      actorIp: req.ip,
      action,
      detail: String(detail).replace(/[\t\r\n]+/g, ' ')
    });
    await persistAppState(nextState);
    appState = nextState;
    return result;
  });
  writeQueue = operation.catch(() => {});
  return operation;
}

function getCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const item = part.trim();
    const index = item.indexOf('=');
    if (index > 0 && item.slice(0, index) === name) return decodeURIComponent(item.slice(index + 1));
  }
  return null;
}

function signSession(expiresAt) {
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySession(token) {
  if (!token || typeof token !== 'string') return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number.isFinite(parsed.exp) && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function isAdmin(req) {
  if (!ADMIN_PASSWORD) return false;
  return verifySession(getCookie(req, 'idi_sid'));
}

function signInstanceSession(kode, expiresAt) {
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt, instansi: kode })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`instance:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

function hasInstanceToken(req, kode) {
  const instance = INSTANCE_ACCESS.get(kode);
  if (!isInstanceConfigured(instance)) return false;
  const token = getCookie(req, 'idi_instansi_sid');
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`instance:${payload}`).digest('base64url');
  if (!safeEqual(sig, expected)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.instansi !== kode || !Number.isFinite(parsed.exp) || parsed.exp <= Date.now()) return false;
    const activity = INSTANCE_ACTIVITY.get(kode);
    if (activity) activity.lastActivityAt = new Date().toISOString();
    return true;
  } catch {
    return false;
  }
}

async function getInstanceSessionOpen(kode) {
  const instance = INSTANCE_ACCESS.get(kode);
  if (!instance) return false;
  if (!USE_PG) return instance.sessionOpen;
  const pool = await ensurePgReady();
  const result = await pool.query('SELECT sesi_terbuka FROM idi_instansi_akses WHERE kode = $1', [kode]);
  instance.sessionOpen = Boolean(result.rows[0] && result.rows[0].sesi_terbuka);
  if (kode === 'dukcapil') dukcapilSessionOpen = instance.sessionOpen;
  return instance.sessionOpen;
}

async function setInstanceSessionOpen(kode, open) {
  const instance = INSTANCE_ACCESS.get(kode);
  if (!instance) return false;
  instance.sessionOpen = open;
  if (kode === 'dukcapil') dukcapilSessionOpen = open;
  if (USE_PG) {
    const pool = await ensurePgReady();
    await pool.query('UPDATE idi_instansi_akses SET sesi_terbuka = $1, updated_at = NOW() WHERE kode = $2', [open, kode]);
  }
  return open;
}

async function getDukcapilSessionOpen() {
  dukcapilSessionOpen = await getInstanceSessionOpen('dukcapil');
  return dukcapilSessionOpen;
}

async function setDukcapilSessionOpen(open) {
  dukcapilSessionOpen = await setInstanceSessionOpen('dukcapil', open);
  return dukcapilSessionOpen;
}

async function isInstance(req, kode) {
  return (await getInstanceSessionOpen(kode)) && hasInstanceToken(req, kode);
}

function requireInstance(kode) {
  return async (req, res, next) => {
    try {
      if (await isInstance(req, kode)) return next();
      res.status(401).json({ error: (await getInstanceSessionOpen(kode)) ? 'Sesi instansi berakhir. Silakan masuk kembali.' : 'Sesi pengisian sedang dikunci oleh Bakesbangpol.' });
    } catch (error) { next(error); }
  };
}

async function requireDukcapil(req, res, next) {
  try {
    if (await isInstance(req, 'dukcapil')) return next();
    res.status(401).json({ error: (await getInstanceSessionOpen('dukcapil')) ? 'Sesi instansi berakhir. Silakan masuk kembali.' : 'Sesi pengisian sedang dikunci oleh Bakesbangpol.' });
  } catch (error) { next(error); }
}

function requireAdmin(req, res, next) {
  if (isAdmin(req)) return next();
  res.status(401).json({ error: 'Sesi admin berakhir. Silakan masuk kembali.' });
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function safeEqual(actual, expected) {
  const actualHash = crypto.createHash('sha256').update(actual).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(actualHash, expectedHash);
}

function setSessionCookie(res, token, maxAgeSeconds) {
  let value = `idi_sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`;
  if (process.env.COOKIE_SECURE === 'true' || IS_VERCEL) value += '; Secure';
  res.setHeader('Set-Cookie', value);
}

function setInstanceCookie(res, token, maxAgeSeconds) {
  let value = `idi_instansi_sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`;
  if (process.env.COOKIE_SECURE === 'true' || IS_VERCEL) value += '; Secure';
  res.setHeader('Set-Cookie', value);
}

function validScore(value) {
  const score = Math.round(Number(String(value).replace(',', '.')) * 100) / 100;
  return Number.isFinite(score) && score >= 0 && score <= 100 ? score : null;
}

function validateIndicator(body) {
  const aspect = String(body.aspek || '').trim();
  const indicator = String(body.indikator || '').trim().slice(0, 200);
  const notes = String(body.catatan || '').trim().slice(0, 1000);
  const score = validScore(body.skor);
  const errors = [];
  if (!ASPECTS.has(aspect)) errors.push('Pilih aspek IDI.');
  if (indicator.length < 3) errors.push('Nama indikator minimal 3 karakter.');
  if (score === null) errors.push('Skor harus antara 0 dan 100.');
  return { aspect, indicator, notes, score, errors };
}

function cleanName(value) {
  return String(value || '').replace(/[^\w .()\-]/g, '_').slice(0, 100);
}

function verifyHeader(header, count, mimetype) {
  if (mimetype === 'application/pdf') return count >= 5 && header.toString('ascii', 0, 5) === '%PDF-';
  if (mimetype === 'image/png') {
    return count >= 8 && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimetype === 'image/jpeg') return count >= 3 && header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  return false;
}

function verifySignature(file) {
  if (file.buffer) {
    return verifyHeader(file.buffer.subarray(0, 12), Math.min(12, file.buffer.length), file.mimetype);
  }
  const descriptor = fs.openSync(file.path, 'r');
  const header = Buffer.alloc(12);
  let count;
  try {
    count = fs.readSync(descriptor, header, 0, header.length, 0);
  } finally {
    fs.closeSync(descriptor);
  }
  return verifyHeader(header, count, file.mimetype);
}

const DOCUMENT_EXTENSIONS = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg'
};
const documentUpload = multer({
  storage: USE_PG
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (_req, _file, callback) => callback(null, UPLOAD_DIR),
        filename: (_req, file, callback) =>
          callback(null, crypto.randomBytes(12).toString('hex') + DOCUMENT_EXTENSIONS[file.mimetype])
      }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => DOCUMENT_EXTENSIONS[file.mimetype]
    ? callback(null, true)
    : callback(new Error('Dokumen harus berformat PDF, PNG, atau JPG.'))
});

function removeDocument(documentPath) {
  if (USE_PG || typeof documentPath !== 'string' || !documentPath.startsWith('/uploads/idi/')) return;
  const filename = path.basename(documentPath);
  fs.unlink(path.join(UPLOAD_DIR, filename), (error) => {
    if (error && error.code !== 'ENOENT') console.error(`[Dokumen E-IDI] ${error.message}`);
  });
}

function uploadDocument(req, res, next) {
  documentUpload.single('dokumen')(req, res, (error) => {
    if (error) {
      if (req.file && req.file.filename) removeDocument('/uploads/idi/' + req.file.filename);
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Ukuran dokumen maksimal 5 MB.'
        : error.message;
      return res.status(400).json({ error: message });
    }
    if (req.file) {
      try {
        if (!verifySignature(req.file)) {
          if (req.file.filename) removeDocument('/uploads/idi/' + req.file.filename);
          return res.status(400).json({ error: 'Isi file tidak sesuai dengan format dokumen yang dipilih.' });
        }
      } catch (verificationError) {
        if (req.file.filename) removeDocument('/uploads/idi/' + req.file.filename);
        return next(verificationError);
      }
    }
    next();
  });
}

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS) {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1 || hops > 5) {
    throw new Error('TRUST_PROXY_HOPS harus bilangan bulat antara 1 dan 5.');
  }
  app.set('trust proxy', hops);
}
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  next();
});
app.use(express.json({ limit: '10kb' }));

app.post('/api/login', (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: 'Login admin belum dikonfigurasi.' });
  const now = Date.now();
  const ip = req.ip;
  const window = loginWindows.get(ip);
  if (!window || window.resetAt <= now) {
    loginWindows.set(ip, { count: 0, resetAt: now + 15 * 60 * 1000 });
    loginAttempts.delete(ip);
  }
  if ((loginAttempts.get(ip) || 0) >= 5) {
    return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' });
  }
  const password = String((req.body && req.body.password) || '');
  if (!safeEqual(password, ADMIN_PASSWORD)) {
    loginAttempts.set(ip, (loginAttempts.get(ip) || 0) + 1);
    return res.status(401).json({ error: 'Password salah.' });
  }
  loginAttempts.delete(ip);
  loginWindows.delete(ip);
  const token = signSession(now + SESSION_MS);
  setSessionCookie(res, token, SESSION_MS / 1000);
  res.json({ ok: true });
});

app.post('/api/logout', (_req, res) => {
  setSessionCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/admin/instansi', requireAdmin, asyncRoute(async (_req, res) => {
  const items = [];
  for (const [kode, instance] of INSTANCE_ACCESS) {
    const activity = INSTANCE_ACTIVITY.get(kode) || {};
    items.push({ kode, nama: instance.nama, terbuka: await getInstanceSessionOpen(kode), dikonfigurasi: isInstanceConfigured(instance), lastLoginAt: activity.lastLoginAt, lastActivityAt: activity.lastActivityAt });
  }
  res.json(items);
}));

app.put('/api/admin/instansi/:kode/sesi', requireAdmin, asyncRoute(async (req, res) => {
  const instance = INSTANCE_ACCESS.get(req.params.kode);
  if (!instance) return res.status(404).json({ error: 'Instansi tidak ditemukan.' });
  if (!isInstanceConfigured(instance)) return res.status(503).json({ error: `Kunci akses ${instance.nama} belum dikonfigurasi.` });
  const terbuka = await setInstanceSessionOpen(req.params.kode, req.body && req.body.terbuka === true);
  res.json({ kode: req.params.kode, nama: instance.nama, terbuka });
}));

app.put('/api/admin/instansi/sesi/tutup-semua', requireAdmin, asyncRoute(async (_req, res) => {
  for (const kode of INSTANCE_ACCESS.keys()) await setInstanceSessionOpen(kode, false);
  res.json({ ok: true, pesan: 'Semua sesi instansi berhasil dikunci.' });
}));

app.put('/api/admin/instansi/sesi/semua', requireAdmin, asyncRoute(async (req, res) => {
  const terbuka = req.body && req.body.terbuka === true;
  for (const [kode, instance] of INSTANCE_ACCESS) {
    if (isInstanceConfigured(instance)) await setInstanceSessionOpen(kode, terbuka);
  }
  res.json({ ok: true, terbuka, pesan: terbuka ? 'Semua sesi instansi dibuka.' : 'Semua sesi instansi dikunci.' });
}));

app.post('/api/instansi/:kode/login', asyncRoute(async (req, res) => {
  const instance = INSTANCE_ACCESS.get(req.params.kode);
  if (!instance) return res.status(404).json({ error: 'Instansi tidak ditemukan.' });
  if (!isInstanceConfigured(instance)) return res.status(503).json({ error: `Kunci akses ${instance.nama} belum dikonfigurasi.` });
  if (!(await getInstanceSessionOpen(req.params.kode))) return res.status(423).json({ error: 'Sesi pengisian sedang dikunci oleh Bakesbangpol.' });
  const key = String((req.body && req.body.key) || '');
  if (!safeEqual(key, instance.password)) return res.status(401).json({ error: 'Kunci akses tidak sesuai.' });
  const activity = INSTANCE_ACTIVITY.get(req.params.kode);
  if (activity) {
    activity.lastLoginAt = new Date().toISOString();
    activity.lastActivityAt = activity.lastLoginAt;
  }
  setInstanceCookie(res, signInstanceSession(req.params.kode, Date.now() + SESSION_MS), SESSION_MS / 1000);
  res.json({ ok: true, kode: req.params.kode, instansi: instance.nama });
}));

app.get('/api/instansi/:kode/me', (req, res, next) => requireInstance(req.params.kode)(req, res, next), asyncRoute(async (req, res) => {
  res.json({ ok: true, kode: req.params.kode, instansi: INSTANCE_ACCESS.get(req.params.kode).nama });
}));

app.post('/api/instansi/login', asyncRoute(async (req, res) => {
  if (!isInstanceConfigured(INSTANCE_ACCESS.get('dukcapil'))) return res.status(503).json({ error: 'Kunci akses Dukcapil belum dikonfigurasi.' });
  if (!(await getDukcapilSessionOpen())) return res.status(423).json({ error: 'Sesi pengisian sedang dikunci oleh Bakesbangpol.' });
  const key = String((req.body && req.body.key) || '');
  if (!safeEqual(key, DUKCAPIL_PASSWORD)) return res.status(401).json({ error: 'Kunci akses tidak sesuai.' });
  setInstanceCookie(res, signInstanceSession(Date.now() + SESSION_MS), SESSION_MS / 1000);
  res.json({ ok: true, instansi: DUKCAPIL_NAME });
}));

app.post('/api/instansi/logout', (_req, res) => {
  setInstanceCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/instansi/me', requireDukcapil, (_req, res) => res.json({ ok: true, instansi: DUKCAPIL_NAME }));

app.get('/api/admin/instansi/dukcapil/sesi', requireAdmin, asyncRoute(async (_req, res) => {
  res.json({ instansi: DUKCAPIL_NAME, terbuka: await getDukcapilSessionOpen(), dikonfigurasi: isInstanceConfigured(INSTANCE_ACCESS.get('dukcapil')) });
}));

app.put('/api/admin/instansi/dukcapil/sesi', requireAdmin, asyncRoute(async (req, res) => {
  if (!isInstanceConfigured(INSTANCE_ACCESS.get('dukcapil'))) return res.status(503).json({ error: 'Kunci akses Dukcapil belum dikonfigurasi.' });
  await setDukcapilSessionOpen(req.body && req.body.terbuka === true);
  res.json({ instansi: DUKCAPIL_NAME, terbuka: dukcapilSessionOpen });
}));

app.get('/api/admin/me', requireAdmin, (_req, res) => res.json({ ok: true }));
app.get('/api/health', async (_req, res) => {
  if (!USE_PG) return res.json({ ok: true, storage: 'json' });
  try {
    await ensurePgReady();
    res.json({ ok: true, storage: 'postgres' });
  } catch (err) {
    res.status(500).json({ ok: false, storage: 'postgres', code: err.code || 'ERR' });
  }
});
app.get('/api/idi', asyncRoute(async (_req, res) => res.json(await getDataset())));

app.get('/api/instansi/indikator', requireDukcapil, asyncRoute(async (_req, res) => {
  const dataset = await getDataset();
  res.json({ instansi: DUKCAPIL_NAME, periodeData: dataset.periodeData, indikator: dataset.indikator });
}));

app.put('/api/instansi/indikator/:id', requireDukcapil, asyncRoute(async (req, res) => {
  const score = validScore(req.body && req.body.skor);
  const notes = String((req.body && req.body.catatan) || '').trim().slice(0, 1000);
  if (score === null) {
    if (req.file && req.file.filename) removeDocument('/uploads/idi/' + req.file.filename);
    return res.status(400).json({ error: 'Skor harus berada antara 0 dan 100.' });
  }
  const nowIso = new Date().toISOString();
  if (USE_PG) {
    const pool = await ensurePgReady();
    const result = await pool.query(
      'UPDATE idi_indikator SET skor = $1, catatan = $2, updated_at = $3 WHERE id = $4 RETURNING id, aspek, indikator, catatan, skor, dokumen, dokumen_nama, updated_at',
      [score, notes, nowIso, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Indikator tidak ditemukan.' });
    const item = result.rows[0];
    await pool.query(
      'INSERT INTO idi_audit (occurred_at, actor_ip, action, detail) VALUES ($1, $2, $3, $4)',
      [nowIso, req.ip || '', 'UBAH', `Dukcapil memperbarui ${item.indikator} (skor ${score})`.slice(0, 500)]
    );
    return res.json({ ...item, skor: Number(item.skor), updatedAt: new Date(item.updated_at).toISOString(), dokumenNama: item.dokumen_nama || '' });
  }
  const result = await mutateDataset(req, 'UBAH', `Dukcapil memperbarui indikator ${req.params.id} (skor ${score})`, (dataset) => {
    const item = dataset.indikator.find((row) => row.id === req.params.id);
    if (!item) {
      const error = new Error('Indikator tidak ditemukan.');
      error.status = 404;
      throw error;
    }
    item.skor = score;
    item.catatan = notes;
    item.updatedAt = nowIso;
    return item;
  });
  res.json(result);
}));

app.get('/api/instansi/:kode/indikator', (req, res, next) => requireInstance(req.params.kode)(req, res, next), asyncRoute(async (req, res) => {
  const dataset = await getDataset();
  res.json({ kode: req.params.kode, instansi: INSTANCE_ACCESS.get(req.params.kode).nama, periodeData: dataset.periodeData, indikator: dataset.indikator });
}));

app.put('/api/instansi/:kode/indikator/:id', (req, res, next) => requireInstance(req.params.kode)(req, res, next), uploadDocument, asyncRoute(async (req, res) => {
  const instance = INSTANCE_ACCESS.get(req.params.kode);
  const score = validScore(req.body && req.body.skor);
  const notes = String((req.body && req.body.catatan) || '').trim().slice(0, 1000);
  if (score === null) {
    if (req.file && req.file.filename) removeDocument('/uploads/idi/' + req.file.filename);
    return res.status(400).json({ error: 'Skor harus berada antara 0 dan 100.' });
  }
  const nowIso = new Date().toISOString();
  if (USE_PG) {
    const pool = await ensurePgReady();
    const currentResult = await pool.query('SELECT * FROM idi_indikator WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!currentResult.rows.length) return res.status(404).json({ error: 'Indikator tidak ditemukan.' });
    const current = currentResult.rows[0];
    const removeOld = req.body.hapus_dokumen === 'on' && !req.file;
    let documentPath = removeOld ? '' : current.dokumen || '';
    let documentName = removeOld ? '' : current.dokumen_nama || '';
    if (req.file) {
      const docId = crypto.randomBytes(8).toString('hex');
      documentPath = '/api/dokumen/' + docId;
      documentName = cleanName(req.file.originalname);
      await pool.query('INSERT INTO idi_dokumen (id, mime_type, filename, data, created_at) VALUES ($1, $2, $3, $4, $5)', [docId, req.file.mimetype, documentName, req.file.buffer, nowIso]);
    }
    const result = await pool.query(
      'UPDATE idi_indikator SET skor = $1, catatan = $2, dokumen = $3, dokumen_nama = $4, updated_at = $5 WHERE id = $6 RETURNING id, aspek, indikator, catatan, skor, dokumen, dokumen_nama, updated_at',
      [score, notes, documentPath, documentName, nowIso, req.params.id]
    );
    if (current.dokumen && current.dokumen !== documentPath && current.dokumen.startsWith('/api/dokumen/')) await pool.query('DELETE FROM idi_dokumen WHERE id = $1', [path.basename(current.dokumen)]);
    const item = result.rows[0];
    await pool.query('INSERT INTO idi_audit (occurred_at, actor_ip, action, detail) VALUES ($1, $2, $3, $4)', [nowIso, req.ip || '', 'UBAH', `${instance.nama} memperbarui ${item.indikator} (skor ${score})`.slice(0, 500)]);
    return res.json({ ...item, skor: Number(item.skor), updatedAt: new Date(item.updated_at).toISOString(), dokumenNama: item.dokumen_nama || '' });
  }
  const newPath = req.file ? '/uploads/idi/' + req.file.filename : '';
  const result = await mutateDataset(req, 'UBAH', `${instance.nama} memperbarui indikator ${req.params.id} (skor ${score})`, (dataset) => {
    const item = dataset.indikator.find((row) => row.id === req.params.id);
    if (!item) { const error = new Error('Indikator tidak ditemukan.'); error.status = 404; throw error; }
    const oldPath = item.dokumen || '';
    item.skor = score;
    item.catatan = notes;
    const removeOld = req.body.hapus_dokumen === 'on' && !req.file;
    item.dokumen = req.file ? newPath : removeOld ? '' : item.dokumen || '';
    item.dokumenNama = req.file ? cleanName(req.file.originalname) : removeOld ? '' : item.dokumenNama || '';
    item.updatedAt = nowIso;
    return { item, oldPath };
  });
  if (result.oldPath && result.oldPath !== result.item.dokumen) removeDocument(result.oldPath);
  res.json(result.item);
}));
app.get('/api/session', (req, res) => res.json({ admin: isAdmin(req) }));

app.get('/api/dokumen/:id', asyncRoute(async (req, res) => {
  if (!USE_PG) return res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
  const pool = await ensurePgReady();
  const result = await pool.query('SELECT mime_type, filename, data FROM idi_dokumen WHERE id = $1', [req.params.id]);
  if (!result.rows.length) return res.status(404).send('Dokumen tidak ditemukan.');
  const doc = result.rows[0];
  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${cleanName(doc.filename)}"`);
  res.send(doc.data);
}));

app.post('/api/idi/indikator', requireAdmin, uploadDocument, asyncRoute(async (req, res) => {
  const value = validateIndicator(req.body || {});
  if (value.errors.length) {
    if (req.file && req.file.filename) removeDocument('/uploads/idi/' + req.file.filename);
    return res.status(400).json({ error: value.errors.join(' ') });
  }
  const id = crypto.randomBytes(6).toString('hex');
  const nowIso = new Date().toISOString();

  if (USE_PG) {
    const pool = await ensurePgReady();
    const client = await pool.connect();
    let documentPath = '';
    const documentName = req.file ? cleanName(req.file.originalname) : '';
    try {
      await client.query('BEGIN');
      if (req.file) {
        const docId = crypto.randomBytes(8).toString('hex');
        documentPath = '/api/dokumen/' + docId;
        await client.query(
          'INSERT INTO idi_dokumen (id, mime_type, filename, data, created_at) VALUES ($1, $2, $3, $4, $5)',
          [docId, req.file.mimetype, documentName, req.file.buffer, nowIso]
        );
      }
      await client.query(
        'INSERT INTO idi_indikator (id, aspek, indikator, catatan, skor, dokumen, dokumen_nama, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [id, value.aspect, value.indicator, value.notes, value.score, documentPath, documentName, nowIso]
      );
      await client.query(
        'INSERT INTO idi_audit (occurred_at, actor_ip, action, detail) VALUES ($1, $2, $3, $4)',
        [nowIso, req.ip || '', 'TAMBAH', `${value.indicator} (skor ${value.score})`.slice(0, 500)]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return res.status(201).json({
      id,
      aspek: value.aspect,
      indikator: value.indicator,
      catatan: value.notes,
      skor: value.score,
      dokumen: documentPath,
      dokumenNama: documentName,
      updatedAt: nowIso
    });
  }

  const documentPath = req.file ? '/uploads/idi/' + req.file.filename : '';
  const documentName = req.file ? cleanName(req.file.originalname) : '';
  try {
    const indicator = await mutateDataset(
      req,
      'TAMBAH',
      `${value.indicator} (skor ${value.score})`,
      (dataset) => {
        const item = {
          id,
          aspek: value.aspect,
          indikator: value.indicator,
          catatan: value.notes,
          skor: value.score,
          dokumen: documentPath,
          dokumenNama: documentName,
          updatedAt: nowIso
        };
        dataset.indikator.push(item);
        return item;
      }
    );
    res.status(201).json(indicator);
  } catch (error) {
    if (req.file) removeDocument(documentPath);
    throw error;
  }
}));

app.put('/api/idi/indikator/:id', requireAdmin, uploadDocument, asyncRoute(async (req, res) => {
  const value = validateIndicator(req.body || {});
  if (value.errors.length) {
    if (req.file && req.file.filename) removeDocument('/uploads/idi/' + req.file.filename);
    return res.status(400).json({ error: value.errors.join(' ') });
  }
  const nowIso = new Date().toISOString();

  if (USE_PG) {
    const pool = await ensurePgReady();
    const client = await pool.connect();
    let updatedItem;
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM idi_indikator WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!existing.rows.length) {
        const error = new Error('Indikator tidak ditemukan.');
        error.status = 404;
        throw error;
      }
      const current = existing.rows[0];
      const removeOld = req.body.hapus_dokumen === 'on' && !req.file;
      let documentPath = removeOld ? '' : current.dokumen || '';
      let documentName = removeOld ? '' : current.dokumen_nama || '';
      if (req.file) {
        const docId = crypto.randomBytes(8).toString('hex');
        documentPath = '/api/dokumen/' + docId;
        documentName = cleanName(req.file.originalname);
        await client.query(
          'INSERT INTO idi_dokumen (id, mime_type, filename, data, created_at) VALUES ($1, $2, $3, $4, $5)',
          [docId, req.file.mimetype, documentName, req.file.buffer, nowIso]
        );
      }
      await client.query(
        'UPDATE idi_indikator SET aspek = $1, indikator = $2, catatan = $3, skor = $4, dokumen = $5, dokumen_nama = $6, updated_at = $7 WHERE id = $8',
        [value.aspect, value.indicator, value.notes, value.score, documentPath, documentName, nowIso, req.params.id]
      );
      if (current.dokumen && current.dokumen !== documentPath && current.dokumen.startsWith('/api/dokumen/')) {
        const oldDocId = path.basename(current.dokumen);
        await client.query('DELETE FROM idi_dokumen WHERE id = $1', [oldDocId]);
      }
      await client.query(
        'INSERT INTO idi_audit (occurred_at, actor_ip, action, detail) VALUES ($1, $2, $3, $4)',
        [nowIso, req.ip || '', 'UBAH', `${value.indicator} (skor diperbarui menjadi ${value.score})`.slice(0, 500)]
      );
      await client.query('COMMIT');
      updatedItem = {
        id: req.params.id,
        aspek: value.aspect,
        indikator: value.indicator,
        catatan: value.notes,
        skor: value.score,
        dokumen: documentPath,
        dokumenNama: documentName,
        updatedAt: nowIso
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return res.json(updatedItem);
  }

  const newPath = req.file ? '/uploads/idi/' + req.file.filename : '';
  try {
    const result = await mutateDataset(
      req,
      'UBAH',
      `${value.indicator} (skor diperbarui menjadi ${value.score})`,
      (dataset) => {
        const index = dataset.indikator.findIndex((item) => item.id === req.params.id);
        if (index < 0) {
          const error = new Error('Indikator tidak ditemukan.');
          error.status = 404;
          throw error;
        }
        const current = dataset.indikator[index];
        const removeOld = req.body.hapus_dokumen === 'on' && !req.file;
        const documentPath = req.file ? newPath : removeOld ? '' : current.dokumen || '';
        const documentName = req.file
          ? cleanName(req.file.originalname)
          : removeOld ? '' : current.dokumenNama || '';
        const item = {
          ...current,
          aspek: value.aspect,
          indikator: value.indicator,
          catatan: value.notes,
          skor: value.score,
          dokumen: documentPath,
          dokumenNama: documentName,
          updatedAt: nowIso
        };
        dataset.indikator[index] = item;
        return { item, oldPath: current.dokumen || '' };
      }
    );
    if (result.oldPath && result.oldPath !== result.item.dokumen) removeDocument(result.oldPath);
    res.json(result.item);
  } catch (error) {
    if (req.file) removeDocument(newPath);
    throw error;
  }
}));

app.delete('/api/idi/indikator/:id', requireAdmin, asyncRoute(async (req, res) => {
  if (USE_PG) {
    const pool = await ensurePgReady();
    const client = await pool.connect();
    const nowIso = new Date().toISOString();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT id, dokumen FROM idi_indikator WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!existing.rows.length) {
        const error = new Error('Indikator tidak ditemukan.');
        error.status = 404;
        throw error;
      }
      const docPath = existing.rows[0].dokumen || '';
      await client.query('DELETE FROM idi_indikator WHERE id = $1', [req.params.id]);
      if (docPath.startsWith('/api/dokumen/')) {
        await client.query('DELETE FROM idi_dokumen WHERE id = $1', [path.basename(docPath)]);
      }
      await client.query(
        'INSERT INTO idi_audit (occurred_at, actor_ip, action, detail) VALUES ($1, $2, $3, $4)',
        [nowIso, req.ip || '', 'HAPUS', `Indikator ${req.params.id}`]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return res.json({ ok: true });
  }

  const removed = await mutateDataset(req, 'HAPUS', `Indikator ${req.params.id}`, (dataset) => {
    const index = dataset.indikator.findIndex((item) => item.id === req.params.id);
    if (index < 0) {
      const error = new Error('Indikator tidak ditemukan.');
      error.status = 404;
      throw error;
    }
    return dataset.indikator.splice(index, 1)[0];
  });
  if (removed.dokumen) removeDocument(removed.dokumen);
  res.json({ ok: true });
}));

app.get(['/admin', '/admin/', '/admin/index.html'], (req, res) => {
  if (!isAdmin(req)) return res.redirect('/admin/login.html?next=%2Fadmin%2F');
  res.sendFile(path.join(PUBLIC_DIR, 'admin', 'index.html'));
});
app.get(['/instansi', '/instansi/', '/instansi/index.html'], async (req, res, next) => {
  try {
    if (!(await isDukcapil(req))) return res.redirect('/instansi/login.html?next=%2Finstansi%2F');
  } catch (error) { return next(error); }
  res.sendFile(path.join(PUBLIC_DIR, 'instansi', 'index.html'));
});
app.get('/instansi/:kode', async (req, res, next) => {
  if (!INSTANCE_ACCESS.has(req.params.kode)) return next();
  try {
    if (!(await isInstance(req, req.params.kode))) return res.redirect(`/instansi/login.html?kode=${encodeURIComponent(req.params.kode)}`);
  } catch (error) { return next(error); }
  res.sendFile(path.join(PUBLIC_DIR, 'instansi', 'index.html'));
});
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
app.use(express.static(PUBLIC_DIR, {
  extensions: ['html'],
  setHeaders: (res, filePath) => {
    if (/\.(png|jpg|jpeg|svg|webp|ico)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    } else if (/\.(css|js)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=300');
    }
  }
}));
app.use((_req, res) => res.status(404).send('Halaman tidak ditemukan.'));
app.use((error, req, res, next) => {
  console.error(`[HTTP ${req.method} ${req.path}] ${error.message}`);
  if (res.headersSent) return next(error);
  const status = Number.isInteger(error.status) ? error.status : 500;
  res.status(status).json({
    error: status === 503 ? error.message : 'Terjadi kesalahan internal. Coba lagi nanti.'
  });
});

if (require.main === module) {
  app.listen(PORT, () => process.stdout.write(`E-IDI server listening on port ${PORT}\n`));
}

module.exports = app;
