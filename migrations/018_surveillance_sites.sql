-- Surveillance des sites : disponibilité (toutes les 15 minutes) et signes de piratage (une fois par jour).
-- Les alertes sont envoyées à Hugo seul, jamais aux clients.

-- État courant de chaque site surveillé.
CREATE TABLE site_monitoring (
  site_id CHAR(36) NOT NULL,
  status ENUM('en_ligne', 'lent', 'hors_ligne') NULL,
  failures SMALLINT UNSIGNED NOT NULL DEFAULT 0,  -- échecs consécutifs
  http_status SMALLINT UNSIGNED NULL,
  response_ms INT UNSIGNED NULL,
  error VARCHAR(300) NULL,
  final_url VARCHAR(2048) NULL,
  checked_at DATETIME(3) NULL,
  security_status ENUM('ras', 'a_verifier', 'suspect') NULL,
  security_findings JSON NULL,
  security_checked_at DATETIME(3) NULL,
  baseline JSON NULL,                             -- référence : scripts externes connus, éléments vérifiés par Hugo
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (site_id),
  CONSTRAINT fk_monitoring_site FOREIGN KEY (site_id) REFERENCES sites (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Historique des contrôles de disponibilité (35 jours conservés), pour le taux de disponibilité.
CREATE TABLE monitoring_checks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  site_id CHAR(36) NOT NULL,
  checked_at DATETIME(3) NOT NULL,
  ok TINYINT(1) NOT NULL,
  http_status SMALLINT UNSIGNED NULL,
  response_ms INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_monitoring_checks (site_id, checked_at),
  CONSTRAINT fk_monitoring_checks_site FOREIGN KEY (site_id) REFERENCES sites (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Incidents : panne ou signe de piratage. Un seul incident ouvert par site et par type (contrôle fait par la base).
CREATE TABLE monitoring_incidents (
  id CHAR(36) NOT NULL,
  site_id CHAR(36) NOT NULL,
  kind ENUM('panne', 'securite') NOT NULL,
  summary VARCHAR(500) NOT NULL,
  details JSON NULL,
  started_at DATETIME(3) NOT NULL,
  ended_at DATETIME(3) NULL,
  resolved_by CHAR(36) NULL,                      -- incident de sécurité clos par Hugo (« vérifié »)
  alert_email_id CHAR(36) NULL,                   -- alerte envoyée à Hugo (une seule par incident)
  recovery_email_id CHAR(36) NULL,                -- « site rétabli » (pannes)
  alert_note VARCHAR(300) NULL,                   -- raison pour laquelle aucune alerte n'est partie
  open_key VARCHAR(50) NULL,                      -- « site:type » tant que l'incident est ouvert, NULL une fois clos (unicité)
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_monitoring_incident_ouvert (open_key),
  KEY idx_monitoring_incidents (site_id, started_at),
  CONSTRAINT fk_monitoring_incidents_site FOREIGN KEY (site_id) REFERENCES sites (id),
  CONSTRAINT fk_monitoring_incidents_alerte FOREIGN KEY (alert_email_id) REFERENCES outbound_emails (id),
  CONSTRAINT fk_monitoring_incidents_retour FOREIGN KEY (recovery_email_id) REFERENCES outbound_emails (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nouveau type d'e-mail : alerte de surveillance adressée à Hugo (jamais à un client).
ALTER TABLE outbound_emails
  MODIFY kind ENUM('libre', 'rappel', 'renvoi', 'essai', 'prospection', 'relance', 'rapport', 'alerte') NOT NULL;
