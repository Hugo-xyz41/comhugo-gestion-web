-- Logo de chaque site (repère visuel) : image PNG carrée de 256 × 256 pixels, préparée dans le navigateur
-- (logo ajusté sur fond blanc), vérifiée par le serveur, stockée en base pour être incluse dans les sauvegardes.
CREATE TABLE site_logos (
  site_id CHAR(36) NOT NULL,
  image MEDIUMBLOB NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  updated_by CHAR(36) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (site_id),
  CONSTRAINT fk_site_logos_site FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
