-- Audits approfondis (demande de Hugo du 17/12/2026) : contrôles automatiques + analyse du contenu par l'IA Claude,
-- rendus en rapport interactif (cases à cocher enregistrées ici). La clé Anthropic est chiffrée dans app_settings
-- (« ia.anthropic_cle »), jamais réaffichée ni écrite dans le code. Seul le contenu public des pages est envoyé à l'IA.
CREATE TABLE deep_audits (
  id CHAR(36) NOT NULL,
  site_id CHAR(36) NOT NULL,
  status ENUM('en_attente', 'en_cours', 'termine', 'echec') NOT NULL,
  progress VARCHAR(200) NULL,                 -- étape en cours, affichée pendant l'analyse
  start_url VARCHAR(2048) NOT NULL,
  pages_read SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  content JSON NULL,                          -- rapport complet (voir src/lib/audit/contenu.ts)
  done_items JSON NULL,                       -- éléments cochés « fait »
  model VARCHAR(80) NULL,
  input_tokens INT UNSIGNED NULL,
  output_tokens INT UNSIGNED NULL,
  cost_cents INT UNSIGNED NULL,               -- estimation en centimes de dollar (tarif public)
  error TEXT NULL,
  requested_by CHAR(36) NULL,
  requested_at DATETIME(3) NOT NULL,
  started_at DATETIME(3) NULL,
  finished_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_deep_audits_site (site_id, requested_at),
  KEY idx_deep_audits_status (status, requested_at),
  CONSTRAINT fk_deep_audits_site FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
