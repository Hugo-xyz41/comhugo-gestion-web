-- Étape 2 : réglages modifiables, rappels de renouvellement, exécutions des tâches planifiées.
-- Aucun e-mail n'est créé ni envoyé ici (étape 3).

-- Réglages modifiables par Hugo (page « Règles »). Valeurs absentes = valeurs par défaut du code.
CREATE TABLE app_settings (
  setting_key VARCHAR(60) NOT NULL,
  value TEXT NOT NULL,
  updated_by CHAR(36) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Jour où la date limite de signature actuelle a été fixée (sert au réglage « aucun rattrapage »).
ALTER TABLE service_periods ADD COLUMN deadline_set_on DATE NULL AFTER quote_deadline;
UPDATE service_periods SET deadline_set_on = DATE(CONVERT_TZ(created_at, '+00:00', 'Europe/Paris'));
UPDATE service_periods SET deadline_set_on = DATE(created_at) WHERE deadline_set_on IS NULL;
ALTER TABLE service_periods MODIFY deadline_set_on DATE NOT NULL;

-- Un rappel = (période, date limite de signature, délai). La clé unique interdit tout doublon,
-- même si deux calculs tournaient en même temps.
CREATE TABLE reminders (
  id CHAR(36) NOT NULL,
  period_id CHAR(36) NOT NULL,
  quote_deadline DATE NOT NULL,
  offset_days SMALLINT UNSIGNED NOT NULL,
  due_on DATE NOT NULL,                        -- date limite − délai
  status ENUM('a_traiter', 'traite', 'ignore', 'remplace', 'obsolete', 'sans_objet') NOT NULL,
  note VARCHAR(500) NULL,
  handled_by CHAR(36) NULL,
  handled_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reminders (period_id, quote_deadline, offset_days),
  KEY idx_reminders_status (status, due_on),
  CONSTRAINT fk_reminders_period FOREIGN KEY (period_id) REFERENCES service_periods (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Journal des tâches planifiées (calcul du matin, lancements manuels).
CREATE TABLE job_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  job VARCHAR(50) NOT NULL,
  trigger_kind ENUM('planifie', 'manuel', 'modification') NOT NULL,
  run_date DATE NOT NULL,                      -- jour de Paris
  status ENUM('en_cours', 'reussi', 'echec') NOT NULL,
  details JSON NULL,
  started_at DATETIME(3) NOT NULL,
  finished_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_job_runs (job, run_date, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
