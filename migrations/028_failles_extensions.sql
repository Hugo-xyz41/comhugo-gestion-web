-- Failles connues des extensions installées (source : Wordfence Intelligence, flux public gratuit avec clé personnelle de Hugo).
-- Seules les failles des extensions présentes sur au moins un site sont gardées ; la table est remplacée à chaque relevé réussi.
-- La clé Wordfence est chiffrée dans app_settings (« technique.wordfence_cle »), jamais réaffichée ni écrite dans le code.
CREATE TABLE plugin_vulnerabilities (
  vuln_id VARCHAR(64) NOT NULL,
  slug VARCHAR(200) NOT NULL,
  title VARCHAR(500) NOT NULL,
  cvss_score DECIMAL(3,1) NULL,
  cvss_rating VARCHAR(20) NULL,
  cve VARCHAR(40) NULL,
  affected JSON NOT NULL,          -- plages de versions touchées : [{ de, deInclus, a, aInclus }]
  patched_versions JSON NOT NULL,  -- versions qui corrigent la faille
  link VARCHAR(500) NULL,
  published_on DATE NULL,
  fetched_at DATETIME(3) NOT NULL,
  PRIMARY KEY (vuln_id, slug),
  KEY ix_plugin_vulnerabilities_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
