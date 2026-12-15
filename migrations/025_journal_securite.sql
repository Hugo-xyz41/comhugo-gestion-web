-- Demande de Hugo du 15/12/2026 : rapport d'analyse des comportements et actions suspects.
-- Le journal du serveur (Apache/o2switch) est lu toutes les 15 minutes ; seules les requêtes suspectes sont gardées
-- (recherche de fichiers PHP ou sensibles, tentatives d'injection SQL ou de code, outils d'attaque), 90 jours au plus.

CREATE TABLE security_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  occurred_at DATETIME(3) NOT NULL,          -- heure UTC de la requête
  ip VARCHAR(45) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  method VARCHAR(10) NOT NULL,
  path VARCHAR(500) NOT NULL,
  status SMALLINT UNSIGNED NOT NULL,
  user_agent VARCHAR(300) NULL,
  line_hash CHAR(64) NOT NULL,               -- empreinte de la ligne du journal : jamais enregistrée deux fois
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_security_events_line (line_hash),
  KEY idx_security_events_date (occurred_at),
  KEY idx_security_events_ip (ip, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Chaque lecture du journal du serveur (pour savoir s'il est bien lu, et quand).
CREATE TABLE security_scans (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ran_at DATETIME(3) NOT NULL,
  lines_read INT UNSIGNED NOT NULL,
  events_found INT UNSIGNED NOT NULL,
  sources VARCHAR(1000) NOT NULL,
  error VARCHAR(500) NULL,
  PRIMARY KEY (id),
  KEY idx_security_scans_date (ran_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
