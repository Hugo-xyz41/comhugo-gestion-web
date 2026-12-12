-- Étape 1c : formules de maintenance, prestations, périodes annuelles, devis, pièces jointes.
-- Montants en centimes (entiers), taux de TVA en points de base (2000 = 20 %).
-- Dates d'échéance en type DATE (sans heure ni fuseau). Horodatages en UTC, fournis par la requête.
-- Rien n'est supprimé : prestations archivées, périodes et devis conservés.

CREATE TABLE maintenance_plans (
  id CHAR(36) NOT NULL,
  code VARCHAR(20) NOT NULL,                   -- vitrine_1 … ecommerce_3 (fixe)
  site_type ENUM('vitrine', 'ecommerce') NOT NULL,
  level TINYINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT NULL,                       -- contenu saisi par Hugo
  annual_price_cents INT UNSIGNED NULL,        -- tarif annuel HT
  included TEXT NULL,                          -- prestations incluses
  conditions TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_plans_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Les six formules du cahier des charges : seuls les noms sont fixés, le contenu est vide (Hugo le saisit).
INSERT INTO maintenance_plans (id, code, site_type, level, name, created_at, updated_at) VALUES
  (UUID(), 'vitrine_1', 'vitrine', 1, 'Maintenance vitrine niveau 1', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'vitrine_2', 'vitrine', 2, 'Maintenance vitrine niveau 2', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'vitrine_3', 'vitrine', 3, 'Maintenance vitrine niveau 3', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'ecommerce_1', 'ecommerce', 1, 'Maintenance e-commerce niveau 1', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'ecommerce_2', 'ecommerce', 2, 'Maintenance e-commerce niveau 2', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'ecommerce_3', 'ecommerce', 3, 'Maintenance e-commerce niveau 3', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));

CREATE TABLE services (
  id CHAR(36) NOT NULL,
  site_id CHAR(36) NOT NULL,
  kind ENUM('hebergement', 'hebergement_domaine', 'hebergement_domaine_maintenance', 'maintenance', 'autre') NOT NULL,
  label VARCHAR(200) NULL,                     -- intitulé (obligatoire pour « autre » : cas particuliers, compléments)
  plan_id CHAR(36) NULL,                       -- formule de maintenance
  description TEXT NULL,                       -- détail de l'offre réellement souscrite
  started_on DATE NULL,                        -- début du contrat
  status ENUM('actif', 'suspendu', 'resilie') NOT NULL,
  notes TEXT NULL,
  archived_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_services_site (site_id),
  CONSTRAINT fk_services_site FOREIGN KEY (site_id) REFERENCES sites (id),
  CONSTRAINT fk_services_plan FOREIGN KEY (plan_id) REFERENCES maintenance_plans (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Une période = une année de contrat. Deux dates distinctes :
--   ends_on        : échéance technique (expiration réelle) ;
--   quote_deadline : date limite de signature du devis de renouvellement (les rappels partiront d'elle, étape 2).
CREATE TABLE service_periods (
  id CHAR(36) NOT NULL,
  service_id CHAR(36) NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  quote_deadline DATE NOT NULL,
  price_ht_cents INT UNSIGNED NOT NULL,
  vat_rate_bp SMALLINT UNSIGNED NOT NULL,
  price_ttc_cents INT UNSIGNED NOT NULL,
  stage ENUM('en_cours', 'a_preparer', 'devis_envoye', 'devis_signe', 'confirme', 'resilie') NOT NULL,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_periods_start (service_id, starts_on),
  KEY idx_periods_ends (ends_on),
  KEY idx_periods_deadline (quote_deadline),
  CONSTRAINT fk_periods_service FOREIGN KEY (service_id) REFERENCES services (id),
  CONSTRAINT ck_periods_dates CHECK (ends_on > starts_on AND quote_deadline <= ends_on),
  CONSTRAINT ck_periods_vat CHECK (vat_rate_bp <= 10000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fichiers stockés hors du dossier public (~/comhugo-gestion/shared/fichiers), servis après contrôle de session.
CREATE TABLE attachments (
  id CHAR(36) NOT NULL,
  entity_type VARCHAR(30) NOT NULL,
  entity_id CHAR(36) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(64) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  sha256 CHAR(64) NOT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attachments_stored (stored_name),
  KEY idx_attachments_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE quotes (
  id CHAR(36) NOT NULL,
  period_id CHAR(36) NOT NULL,
  number VARCHAR(50) NOT NULL,                 -- numéro du devis (logiciel de facturation de Hugo)
  price_ht_cents INT UNSIGNED NULL,
  sent_on DATE NULL,
  signed_on DATE NULL,
  attachment_id CHAR(36) NULL,                 -- devis signé (PDF)
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_quotes_number (number),
  KEY idx_quotes_period (period_id),
  CONSTRAINT fk_quotes_period FOREIGN KEY (period_id) REFERENCES service_periods (id),
  CONSTRAINT fk_quotes_attachment FOREIGN KEY (attachment_id) REFERENCES attachments (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
