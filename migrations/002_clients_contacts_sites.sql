-- Étape 1b : clients, contacts, sites.
-- Rien n'est supprimé : les fiches sont archivées (archived_at) et restent consultables.
-- Horodatages en UTC, fournis par la requête (voir 001).

CREATE TABLE clients (
  id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,                  -- entreprise (ou nom du particulier)
  name_key VARCHAR(200) NOT NULL,              -- nom simplifié, pour repérer les doublons
  status ENUM('actif', 'inactif', 'prospect', 'ancien') NOT NULL,
  notes TEXT NULL,
  archived_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_clients_name_key (name_key),
  KEY idx_clients_status (status, archived_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE contacts (
  id CHAR(36) NOT NULL,
  client_id CHAR(36) NOT NULL,
  first_name VARCHAR(100) NULL,
  last_name VARCHAR(100) NOT NULL,
  job_title VARCHAR(100) NULL,                 -- fonction (gérant, assistante…)
  email VARCHAR(254) NULL,
  email_secondary VARCHAR(254) NULL,
  phone VARCHAR(30) NULL,
  address VARCHAR(255) NULL,
  postal_code VARCHAR(10) NULL,
  city VARCHAR(100) NULL,
  country VARCHAR(100) NULL,
  notes TEXT NULL,
  archived_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_contacts_client (client_id),
  KEY idx_contacts_email (email),
  CONSTRAINT fk_contacts_client FOREIGN KEY (client_id) REFERENCES clients (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sites (
  id CHAR(36) NOT NULL,
  client_id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  url VARCHAR(500) NOT NULL,
  url_key VARCHAR(500) NOT NULL,               -- adresse simplifiée (sans https, www, / final) : un site = une fiche
  main_contact_id CHAR(36) NULL,
  started_on DATE NULL,                        -- date de création ou de reprise du site
  start_kind ENUM('creation', 'reprise') NULL,
  notes TEXT NULL,
  archived_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sites_url_key (url_key),
  KEY idx_sites_client (client_id),
  CONSTRAINT fk_sites_client FOREIGN KEY (client_id) REFERENCES clients (id),
  CONSTRAINT fk_sites_main_contact FOREIGN KEY (main_contact_id) REFERENCES contacts (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
