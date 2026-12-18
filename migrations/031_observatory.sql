-- 19/12/2026, demande de Hugo : note de sécurité de la configuration de chaque site par Mozilla Observatory (service public gratuit, sans clé),
-- dernière analyse seulement ; ajoutée au rapport de maintenance du client si Hugo le coche.
CREATE TABLE site_observatory (
  site_id CHAR(36) NOT NULL,
  grade VARCHAR(3) NULL,                       -- A+ … F
  score SMALLINT NULL,
  tests_passed TINYINT UNSIGNED NULL,
  tests_failed TINYINT UNSIGNED NULL,
  tests_quantity TINYINT UNSIGNED NULL,
  failed JSON NULL,                            -- points non réussis : [{ "cle": "…", "malus": -20 }]
  error VARCHAR(300) NULL,                     -- analyse impossible (site injoignable, service indisponible…)
  scanned_at DATETIME(3) NULL,                 -- date de l'analyse chez Mozilla
  checked_at DATETIME(3) NOT NULL,             -- dernière demande de l'application
  PRIMARY KEY (site_id),
  CONSTRAINT fk_site_observatory_site FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
