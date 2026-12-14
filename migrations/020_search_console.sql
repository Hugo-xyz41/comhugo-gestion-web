-- Google Search Console (lecture seule, par compte de service) : dernières données de chaque site.
-- Le fichier de clé du compte de service est chiffré dans app_settings (« searchconsole.compte »), jamais réaffiché.
CREATE TABLE search_console_sites (
  site_id CHAR(36) NOT NULL,
  property VARCHAR(500) NULL,                  -- propriété Search Console retenue (préfixe d'URL ou sc-domain:)
  data JSON NULL,                              -- recherches (28 jours et 28 précédents), principales requêtes et pages, sitemaps
  error VARCHAR(500) NULL,                     -- raison si aucune donnée (propriété introuvable, accès refusé…)
  fetched_at DATETIME(3) NOT NULL,
  PRIMARY KEY (site_id),
  CONSTRAINT fk_search_console_site FOREIGN KEY (site_id) REFERENCES sites (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
