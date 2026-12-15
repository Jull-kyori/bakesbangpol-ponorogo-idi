-- Skema MySQL untuk Aplikasi Indeks Demokrasi Indonesia (E-IDI) Kabupaten Ponorogo
-- Kompatibel dengan MySQL 8.0+ / MariaDB 10.5+ (charset utf8mb4)

CREATE DATABASE IF NOT EXISTS `bakesbangpol_idi`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `bakesbangpol_idi`;

CREATE TABLE IF NOT EXISTS `idi_meta` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `tahun` SMALLINT UNSIGNED NOT NULL,
  `periode_data` SMALLINT UNSIGNED NOT NULL,
  `skor_total` DECIMAL(5,2) NOT NULL,
  `sumber_tren` VARCHAR(255) NOT NULL DEFAULT '',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `idi_aspek` (
  `kode` VARCHAR(50) NOT NULL,
  `romawi` VARCHAR(20) NOT NULL,
  `judul` VARCHAR(100) NOT NULL,
  `singkat` VARCHAR(100) NOT NULL,
  `deskripsi` VARCHAR(255) NOT NULL,
  `skor` DECIMAL(5,2) NOT NULL,
  `ikon` VARCHAR(60) NOT NULL,
  `urutan` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`kode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `idi_tren` (
  `tahun` SMALLINT UNSIGNED NOT NULL,
  `nilai` DECIMAL(5,2) NOT NULL,
  PRIMARY KEY (`tahun`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `idi_indikator` (
  `id` VARCHAR(32) NOT NULL,
  `aspek` VARCHAR(50) NOT NULL,
  `indikator` VARCHAR(200) NOT NULL,
  `catatan` TEXT NOT NULL,
  `skor` DECIMAL(5,2) NOT NULL,
  `dokumen` VARCHAR(255) NOT NULL DEFAULT '',
  `dokumen_nama` VARCHAR(120) NOT NULL DEFAULT '',
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_idi_indikator_aspek` (`aspek`),
  KEY `idx_idi_indikator_updated` (`updated_at`),
  CONSTRAINT `fk_idi_indikator_aspek`
    FOREIGN KEY (`aspek`) REFERENCES `idi_aspek` (`kode`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `idi_dokumen` (
  `id` VARCHAR(32) NOT NULL,
  `mime_type` VARCHAR(64) NOT NULL,
  `filename` VARCHAR(120) NOT NULL,
  `data` MEDIUMBLOB NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `idi_audit` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `occurred_at` DATETIME(3) NOT NULL,
  `actor_ip` VARCHAR(64) NOT NULL DEFAULT '',
  `action` ENUM('TAMBAH', 'UBAH', 'HAPUS') NOT NULL,
  `detail` VARCHAR(500) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_idi_audit_occurred` (`occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
