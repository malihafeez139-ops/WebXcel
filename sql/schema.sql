-- WebXcel database schema (MySQL 5.7+ / MariaDB 10.3+)
CREATE DATABASE IF NOT EXISTS excel118 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE excel118;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  is_guest TINYINT(1) NOT NULL DEFAULT 0,
  is_admin TINYINT(1) NOT NULL DEFAULT 0,
  plan VARCHAR(10) NOT NULL DEFAULT 'free',
  premium_until DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- A workbook stores all sheets, cell values, formulas, styles, charts,
-- conditional-format rules and comments as one JSON document (data).
CREATE TABLE IF NOT EXISTS workbooks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  owner_id INT NOT NULL,
  title VARCHAR(160) NOT NULL DEFAULT 'Untitled spreadsheet',
  data LONGTEXT NOT NULL,
  rev INT NOT NULL DEFAULT 1,
  starred TINYINT(1) NOT NULL DEFAULT 0,
  trashed TINYINT(1) NOT NULL DEFAULT 0,
  link_token CHAR(32) NULL UNIQUE,
  link_role VARCHAR(10) NULL,
  updated_by INT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX (owner_id, trashed)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS shares (
  workbook_id INT NOT NULL,
  user_id INT NOT NULL,
  role ENUM('editor','viewer') NOT NULL DEFAULT 'viewer',
  PRIMARY KEY (workbook_id, user_id),
  FOREIGN KEY (workbook_id) REFERENCES workbooks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS versions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workbook_id INT NOT NULL,
  rev INT NOT NULL,
  label VARCHAR(120) NULL,
  snapshot LONGTEXT NOT NULL,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (workbook_id) REFERENCES workbooks(id) ON DELETE CASCADE,
  INDEX (workbook_id, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS presence (
  workbook_id INT NOT NULL,
  user_id INT NOT NULL,
  sheet INT NOT NULL DEFAULT 0,
  r INT NOT NULL DEFAULT 0,
  c INT NOT NULL DEFAULT 0,
  seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (workbook_id, user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workbook_id INT NOT NULL,
  user_id INT NULL,
  action VARCHAR(40) NOT NULL,
  detail VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (workbook_id, id)
) ENGINE=InnoDB;

-- Web scraping module
CREATE TABLE IF NOT EXISTS scrape_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  url VARCHAR(500) NOT NULL,
  mode VARCHAR(20) NOT NULL,
  selector_text VARCHAR(200) NULL,
  status VARCHAR(40) NOT NULL,
  rows_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS scrape_cache (
  cache_key CHAR(64) PRIMARY KEY,
  payload LONGTEXT NOT NULL,
  fetched_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Premium upgrade requests (an administrator approves them in admin.php)
CREATE TABLE IF NOT EXISTS upgrade_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  note VARCHAR(300) NOT NULL DEFAULT '',
  status VARCHAR(12) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP NULL,
  INDEX (status), INDEX (user_id)
) ENGINE=InnoDB;
-- The admin account (admin@webxcel.com / Admin@123) is created automatically on first page load.
