-- Étape 1a : compte administrateur, double authentification, sessions, journal.
-- Convention : toutes les dates et heures sont en UTC et toujours fournies par la requête
-- (UTC_TIMESTAMP), jamais par une valeur par défaut qui dépendrait du fuseau du serveur.
-- Les migrations ne font qu'AJOUTER : une version précédente doit pouvoir fonctionner après elles.

CREATE TABLE users (
  id CHAR(36) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  totp_secret_enc VARCHAR(255) NOT NULL,      -- secret de double authentification, chiffré (AES-256-GCM)
  totp_last_step BIGINT NULL,                  -- dernier code accepté : un code ne sert qu'une fois
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE recovery_codes (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  code_hash CHAR(64) NOT NULL,                 -- empreinte HMAC : le code lui-même n'est jamais stocké
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_recovery_codes (user_id, code_hash),
  CONSTRAINT fk_recovery_codes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sessions (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,                -- empreinte du jeton : le jeton n'existe que dans le cookie
  stage ENUM('second_factor', 'complete') NOT NULL,
  created_at DATETIME(3) NOT NULL,
  last_seen_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_token (token_hash),
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Liens à usage unique créés sur le serveur (bin/creer-lien-admin.sh) pour créer ou réinitialiser le compte.
CREATE TABLE setup_tokens (
  id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  purpose ENUM('creation', 'reset') NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  pending_email VARCHAR(254) NULL,             -- étape 1 enregistrée, en attente du code de confirmation
  pending_password_hash VARCHAR(255) NULL,
  pending_totp_secret_enc VARCHAR(255) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_setup_tokens_token (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE login_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ip VARCHAR(45) NOT NULL,
  email VARCHAR(254) NULL,
  step ENUM('password', 'second_factor', 'setup', 'account') NOT NULL,
  succeeded TINYINT(1) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_login_attempts_ip (ip, created_at),
  KEY idx_login_attempts_email (email, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Journal des opérations sensibles (toutes étapes). Ne contient jamais de secret.
CREATE TABLE activity_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id CHAR(36) NULL,
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NULL,
  entity_id CHAR(36) NULL,
  details JSON NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_activity_log_created (created_at),
  KEY idx_activity_log_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
