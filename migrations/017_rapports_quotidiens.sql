-- Étape 7a : rapport quotidien (9 h par défaut), consultable dans l'application, avec un résumé envoyé à Hugo seul.
-- Le rapport ne crée ni n'envoie aucun e-mail à un client.

-- Un rapport par jour (jour de Paris). Le contenu est figé tel qu'il a été calculé : les anciens rapports restent consultables.
CREATE TABLE daily_reports (
  id CHAR(36) NOT NULL,
  report_date DATE NOT NULL,
  content JSON NOT NULL,                       -- éléments à traiter, à prévoir, sans intervention (voir src/lib/metier/rapport.ts)
  urgent_count SMALLINT UNSIGNED NOT NULL,
  planned_count SMALLINT UNSIGNED NOT NULL,
  scheduled_at DATETIME(3) NULL,               -- passage de la tâche planifiée (une seule fois par jour)
  email_id CHAR(36) NULL,                      -- résumé envoyé à Hugo (une seule fois par jour, réservé avant l'envoi)
  email_note VARCHAR(300) NULL,                -- raison pour laquelle aucun résumé n'est parti (réglage, messagerie…)
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_daily_reports_date (report_date),
  CONSTRAINT fk_daily_reports_email FOREIGN KEY (email_id) REFERENCES outbound_emails (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nouveau type d'e-mail : le résumé quotidien adressé à Hugo (jamais à un client).
ALTER TABLE outbound_emails
  MODIFY kind ENUM('libre', 'rappel', 'renvoi', 'essai', 'prospection', 'relance', 'rapport') NOT NULL;
