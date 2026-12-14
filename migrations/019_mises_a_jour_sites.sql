-- Journal des mises à jour complètes d'un site, faites à la main par Hugo (WordPress, thème, extensions…).
-- Une ligne par mise à jour : date (jour de Paris), note facultative pour le suivi. Rien n'est supprimé.
CREATE TABLE site_updates (
  id CHAR(36) NOT NULL,
  site_id CHAR(36) NOT NULL,
  done_on DATE NOT NULL,
  note VARCHAR(2000) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_site_updates (site_id, done_on),
  CONSTRAINT fk_site_updates_site FOREIGN KEY (site_id) REFERENCES sites (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
