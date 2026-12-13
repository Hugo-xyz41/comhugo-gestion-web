-- Étape 4 : prospection, relances, liste d'opposition (RGPD).
-- Aucune relance ne part toute seule : l'application indique les relances à faire, Hugo prépare et envoie.

-- Prospects : entreprises démarchées, avec les informations exigées par le RGPD (provenance, date de collecte, base légale).
CREATE TABLE prospects (
  id CHAR(36) NOT NULL,
  company_name VARCHAR(200) NOT NULL,
  name_key VARCHAR(200) NOT NULL,
  first_name VARCHAR(100) NULL,
  last_name VARCHAR(100) NULL,
  job_title VARCHAR(100) NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(30) NULL,
  website VARCHAR(500) NULL,
  website_key VARCHAR(500) NULL,
  activity VARCHAR(150) NULL,                  -- type d'activité
  technology VARCHAR(150) NULL,                -- technologie du site actuel (WordPress, Wix…)
  city VARCHAR(100) NULL,
  status ENUM('a_contacter', 'contacte', 'interesse', 'devis_envoye', 'gagne', 'perdu', 'opposition') NOT NULL,
  source VARCHAR(255) NOT NULL,                -- provenance de la donnée
  collected_on DATE NOT NULL,                  -- date de collecte
  legal_basis ENUM('interet_legitime', 'consentement') NOT NULL,
  first_contacted_on DATE NULL,                -- premier contact : point de départ des relances
  last_contact_on DATE NULL,                   -- dernier contact : point de départ de la durée de conservation (3 ans)
  client_id CHAR(36) NULL,                     -- fiche client créée par « Transformer en client »
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_prospects_email (email),
  UNIQUE KEY uq_prospects_website (website_key),
  KEY idx_prospects_status (status),
  KEY idx_prospects_name (name_key),
  CONSTRAINT fk_prospects_client FOREIGN KEY (client_id) REFERENCES clients (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Relances faites : une ligne par relance (n° 1, 2, 3…), envoyée par e-mail ou « passée » (faite autrement).
-- La clé unique interdit de compter deux fois la même relance.
CREATE TABLE prospect_followups (
  id CHAR(36) NOT NULL,
  prospect_id CHAR(36) NOT NULL,
  rank_number TINYINT UNSIGNED NOT NULL,
  status ENUM('envoyee', 'passee') NOT NULL,
  email_id CHAR(36) NULL,
  handled_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_followups (prospect_id, rank_number),
  CONSTRAINT fk_followups_prospect FOREIGN KEY (prospect_id) REFERENCES prospects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Liste d'opposition : adresses ou domaines à ne plus contacter. Vérifiée avant chaque envoi.
-- Conservée même si le prospect est supprimé (c'est ce qui garantit qu'il ne sera plus recontacté).
CREATE TABLE suppression_list (
  id CHAR(36) NOT NULL,
  kind ENUM('email', 'domaine') NOT NULL,
  value VARCHAR(254) NOT NULL,
  reason ENUM('reponse_stop', 'demande', 'manuel') NOT NULL,
  note VARCHAR(500) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_suppression (kind, value)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE outbound_emails
  MODIFY kind ENUM('libre', 'rappel', 'renvoi', 'essai', 'prospection', 'relance') NOT NULL,
  ADD COLUMN prospect_id CHAR(36) NULL AFTER client_id,
  ADD COLUMN followup_rank TINYINT UNSIGNED NULL AFTER reminder_id,
  ADD KEY idx_outbound_prospect (prospect_id, created_at),
  ADD CONSTRAINT fk_outbound_prospect FOREIGN KEY (prospect_id) REFERENCES prospects (id);

-- Modèles de départ (textes proposés, à relire et modifier par Hugo). La phrase « STOP » est ajoutée
-- automatiquement à chaque e-mail de prospection : elle n'a pas à figurer dans le modèle.
INSERT INTO email_templates (id, code, name, subject, body, created_at, updated_at) VALUES
(UUID(), 'prospection_contact', 'Prospection — premier contact',
 'Votre site internet – {{entreprise}}',
 'Bonjour {{prenom}},\n\nJe suis Hugo Leroy, graphiste et créateur de sites internet (Com''Hugo).\n\nEn découvrant {{entreprise}}, je me suis permis de regarder votre site {{adresse_site}}. Je serais ravi d''échanger avec vous sur ce qui pourrait le rendre plus efficace : présentation, référencement, rapidité, mises à jour.\n\nSeriez-vous disponible pour un court échange téléphonique dans les prochains jours ?\n\nBien cordialement,',
 UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
(UUID(), 'prospection_relance', 'Prospection — relance',
 'Votre site internet – {{entreprise}}',
 'Bonjour {{prenom}},\n\nJe me permets de revenir vers vous au sujet de mon précédent message concernant votre site internet.\n\nSi le sujet vous intéresse, je reste disponible pour un échange rapide, au moment qui vous convient.\n\nBien cordialement,',
 UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));
