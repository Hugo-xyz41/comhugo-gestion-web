-- Étape 6 : audits SEO des sites (technique, éditorial, performance), historique et rapports PDF.
-- Aucun résultat inventé : un contrôle impossible à mener est enregistré « non vérifié ».

-- Un audit d'un site. Les audits demandés attendent dans la file (« en_attente ») et sont traités un par un.
CREATE TABLE seo_audits (
  id CHAR(36) NOT NULL,
  site_id CHAR(36) NOT NULL,
  trigger_kind ENUM('manuel', 'campagne') NOT NULL,
  status ENUM('en_attente', 'en_cours', 'termine', 'echec') NOT NULL,
  start_url VARCHAR(2048) NOT NULL,             -- adresse du site au moment de l'audit
  pages_crawled SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  pages_limit SMALLINT UNSIGNED NOT NULL,
  -- Notes sur 100 ; NULL = non vérifiée (aucun contrôle de la catégorie n'a pu être mené).
  score_global TINYINT UNSIGNED NULL,
  score_technical TINYINT UNSIGNED NULL,
  score_editorial TINYINT UNSIGNED NULL,
  score_performance TINYINT UNSIGNED NULL,
  -- Mesures Google PageSpeed Insights (mobile), telles que renvoyées ; NULL si non obtenues.
  pagespeed JSON NULL,
  error TEXT NULL,
  requested_by CHAR(36) NULL,
  requested_at DATETIME(3) NOT NULL,
  started_at DATETIME(3) NULL,
  finished_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_seo_audits_site (site_id, requested_at),
  KEY idx_seo_audits_status (status, requested_at),
  CONSTRAINT fk_seo_audits_site FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pages lues pendant un audit.
CREATE TABLE seo_audit_pages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  audit_id CHAR(36) NOT NULL,
  url VARCHAR(2048) NOT NULL,
  status_code SMALLINT NULL,                     -- NULL : pas de réponse
  redirect_to VARCHAR(2048) NULL,
  response_ms INT UNSIGNED NULL,
  bytes INT UNSIGNED NULL,
  title VARCHAR(500) NULL,
  meta_description VARCHAR(1000) NULL,
  h1_count SMALLINT UNSIGNED NULL,
  words INT UNSIGNED NULL,
  images SMALLINT UNSIGNED NULL,
  images_without_alt SMALLINT UNSIGNED NULL,
  internal_links SMALLINT UNSIGNED NULL,
  external_links SMALLINT UNSIGNED NULL,
  canonical VARCHAR(2048) NULL,
  robots_meta VARCHAR(200) NULL,
  indexable TINYINT(1) NULL,
  PRIMARY KEY (id),
  KEY idx_seo_pages_audit (audit_id),
  CONSTRAINT fk_seo_pages_audit FOREIGN KEY (audit_id) REFERENCES seo_audits (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Résultat de chaque contrôle : critique, à améliorer, correct ou non vérifié, avec la recommandation.
CREATE TABLE seo_issues (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  audit_id CHAR(36) NOT NULL,
  code VARCHAR(50) NOT NULL,
  category ENUM('technique', 'editorial', 'performance') NOT NULL,
  level ENUM('critique', 'a_ameliorer', 'correct', 'non_verifie') NOT NULL,
  title VARCHAR(200) NOT NULL,
  detail TEXT NULL,
  recommendation TEXT NULL,
  pages JSON NULL,                               -- adresses concernées (50 au plus)
  PRIMARY KEY (id),
  UNIQUE KEY uq_seo_issue (audit_id, code),
  CONSTRAINT fk_seo_issues_audit FOREIGN KEY (audit_id) REFERENCES seo_audits (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
