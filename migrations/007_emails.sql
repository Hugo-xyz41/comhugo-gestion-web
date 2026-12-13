-- Étape 3 : e-mails. Réglages SMTP (mot de passe chiffré), modèles, historique complet des envois.
-- Un e-mail n'est envoyé que lorsque Hugo clique sur « Envoyer » et confirme : rien ne part tout seul.

-- Réglages SMTP : une seule ligne (id = 1). Le mot de passe est chiffré (AES-256-GCM, clé APP_ENCRYPTION_KEY).
CREATE TABLE smtp_settings (
  id TINYINT UNSIGNED NOT NULL,
  host VARCHAR(255) NOT NULL,
  port SMALLINT UNSIGNED NOT NULL,
  secure TINYINT(1) NOT NULL,                  -- 1 : chiffré dès la connexion (465) ; 0 : STARTTLS obligatoire (587)
  username VARCHAR(255) NOT NULL,
  password_encrypted TEXT NULL,
  from_name VARCHAR(120) NOT NULL,
  from_email VARCHAR(254) NOT NULL,
  reply_to VARCHAR(254) NULL,
  bcc_email VARCHAR(254) NULL,                 -- copie cachée de chaque envoi (choix de Hugo)
  signature TEXT NULL,
  updated_by CHAR(36) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Modèles de messages, modifiables par Hugo. Variables entre doubles accolades : {{client}}, {{echeance}}…
CREATE TABLE email_templates (
  id CHAR(36) NOT NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  subject VARCHAR(250) NOT NULL,
  body TEXT NOT NULL,
  updated_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_email_templates_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Chaque e-mail, du brouillon à l'envoi. Rien n'est supprimé : c'est l'historique des envois.
--   to_email     : destinataire choisi par Hugo ;
--   delivered_to : adresse à laquelle le message est réellement parti (en préproduction : l'adresse de test) ;
--   resend_of    : e-mail d'origine d'un renvoi.
CREATE TABLE outbound_emails (
  id CHAR(36) NOT NULL,
  kind ENUM('libre', 'rappel', 'renvoi', 'essai') NOT NULL,
  client_id CHAR(36) NULL,
  contact_id CHAR(36) NULL,
  period_id CHAR(36) NULL,
  reminder_id CHAR(36) NULL,
  template_id CHAR(36) NULL,
  resend_of CHAR(36) NULL,
  to_email VARCHAR(254) NOT NULL,
  to_name VARCHAR(200) NULL,
  subject VARCHAR(250) NOT NULL,
  body_source TEXT NOT NULL,                   -- texte saisi par Hugo
  body_html MEDIUMTEXT NOT NULL,               -- message mis en page, tel qu'envoyé
  body_text MEDIUMTEXT NOT NULL,               -- version texte, tel qu'envoyée
  status ENUM('brouillon', 'envoi_en_cours', 'envoye', 'erreur', 'a_verifier', 'annule') NOT NULL,
  environment VARCHAR(20) NULL,
  delivered_to VARCHAR(254) NULL,
  bcc_email VARCHAR(254) NULL,
  message_id VARCHAR(255) NULL,
  smtp_response VARCHAR(500) NULL,
  error VARCHAR(500) NULL,
  created_by CHAR(36) NULL,
  sent_by CHAR(36) NULL,
  attempted_at DATETIME(3) NULL,
  sent_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_outbound_client (client_id, created_at),
  KEY idx_outbound_status (status, created_at),
  KEY idx_outbound_reminder (reminder_id),
  KEY idx_outbound_resend (resend_of),
  CONSTRAINT fk_outbound_client FOREIGN KEY (client_id) REFERENCES clients (id),
  CONSTRAINT fk_outbound_contact FOREIGN KEY (contact_id) REFERENCES contacts (id),
  CONSTRAINT fk_outbound_period FOREIGN KEY (period_id) REFERENCES service_periods (id),
  CONSTRAINT fk_outbound_reminder FOREIGN KEY (reminder_id) REFERENCES reminders (id),
  CONSTRAINT fk_outbound_template FOREIGN KEY (template_id) REFERENCES email_templates (id),
  CONSTRAINT fk_outbound_resend FOREIGN KEY (resend_of) REFERENCES outbound_emails (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Modèle de départ pour les rappels : texte proposé, à relire et modifier par Hugo dans « E-mails › Modèles ».
INSERT INTO email_templates (id, code, name, subject, body, created_at, updated_at) VALUES
(UUID(), 'rappel_renouvellement', 'Rappel de renouvellement',
 'Renouvellement de votre {{prestation}} – {{site}}',
 'Bonjour {{prenom}},\n\nVotre {{prestation}} pour le site {{site}} arrive à échéance le **{{echeance}}**.\n\nPour assurer la continuité du service, merci de me retourner le devis signé avant le **{{date_limite}}**.\n\nMontant du renouvellement : {{montant_ht}} HT ({{montant_ttc}} TTC).\n\nJe reste à votre disposition pour toute question.\n\nBien cordialement,',
 UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));
