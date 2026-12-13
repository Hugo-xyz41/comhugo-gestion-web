-- Étape 5 : fiche technique de chaque site, extensions WordPress, contrôles automatiques de nuit.
-- Aucun mot de passe : seulement une référence vers l'entrée du gestionnaire de mots de passe de Hugo.

-- Fiche technique (une par site), saisie à la main ou remplie en collant les infos « Santé du site » de WordPress.
CREATE TABLE tech_profiles (
  site_id CHAR(36) NOT NULL,
  -- Environnement
  cms VARCHAR(60) NULL,
  wp_version VARCHAR(30) NULL,
  theme VARCHAR(150) NULL,
  theme_version VARCHAR(30) NULL,
  builder VARCHAR(100) NULL,                   -- constructeur de pages : Divi, Elementor, Gutenberg…
  php_version VARCHAR(30) NULL,
  db_version VARCHAR(60) NULL,                 -- MySQL ou MariaDB
  host VARCHAR(150) NULL,                      -- hébergeur
  server VARCHAR(150) NULL,
  hosting_type VARCHAR(100) NULL,
  domain VARCHAR(253) NULL,
  registrar VARCHAR(150) NULL,
  -- Sécurité
  ssl_active TINYINT(1) NULL,
  ssl_expires_on DATE NULL,                    -- saisie manuelle ; le contrôle de nuit relève aussi la date réelle
  firewall VARCHAR(200) NULL,
  antispam VARCHAR(200) NULL,
  security_plugin VARCHAR(200) NULL,
  auto_backups TINYINT(1) NULL,
  backup_frequency VARCHAR(100) NULL,
  last_backup_checked_on DATE NULL,
  admin_protection VARCHAR(300) NULL,
  two_factor TINYINT(1) NULL,
  other_security TEXT NULL,
  -- Accès : référence seulement (ex. « Bitwarden › Clients › Boulangerie »), jamais de mot de passe.
  password_ref VARCHAR(300) NULL,
  notes TEXT NULL,
  checked_on DATE NULL,                        -- dernière vérification complète de la fiche par Hugo
  updated_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (site_id),
  CONSTRAINT fk_tech_profiles_site FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Extensions WordPress installées sur chaque site.
CREATE TABLE site_plugins (
  id CHAR(36) NOT NULL,
  site_id CHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  version VARCHAR(50) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  checked_on DATE NULL,                        -- dernière vérification par Hugo
  comments TEXT NULL,
  -- Annuaire wordpress.org (contrôle de nuit) : identifiant, dernière version publiée, statut.
  wporg_slug VARCHAR(200) NULL,
  slug_manual TINYINT(1) NOT NULL DEFAULT 0,   -- identifiant corrigé par Hugo : jamais recherché à nouveau
  latest_version VARCHAR(50) NULL,
  directory_status ENUM('present', 'absent', 'ferme') NULL,  -- absent : hors annuaire (payante, sur mesure) ; ferme : retirée de l'annuaire
  directory_checked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_site_plugins_name (site_id, name),
  CONSTRAINT fk_site_plugins_site FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Résultat du dernier contrôle automatique de chaque site (certificat SSL relevé sur le site lui-même).
CREATE TABLE tech_checks (
  site_id CHAR(36) NOT NULL,
  checked_at DATETIME(3) NOT NULL,
  ssl_expires_on DATE NULL,
  ssl_issuer VARCHAR(200) NULL,
  ssl_error VARCHAR(300) NULL,
  PRIMARY KEY (site_id),
  CONSTRAINT fk_tech_checks_site FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Références publiques relevées chaque nuit : dernière version de WordPress, versions de PHP et leur fin de support.
CREATE TABLE tech_references (
  ref_key VARCHAR(40) NOT NULL,
  value JSON NOT NULL,
  fetched_at DATETIME(3) NOT NULL,
  PRIMARY KEY (ref_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
