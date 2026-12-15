-- Rapports de maintenance en PDF pour le client (demande de Hugo du 15/12/2026) : générés à la demande par Hugo, pour un
-- mois, un trimestre ou une année. Chaque génération est notée pour afficher la date du dernier rapport sur la fiche du site.
CREATE TABLE maintenance_reports (
  id CHAR(36) NOT NULL,
  site_id CHAR(36) NOT NULL,
  period_kind ENUM('mois', 'trimestre', 'annee') NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  generated_by CHAR(36) NULL,
  generated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_maintenance_reports_site (site_id, generated_at),
  CONSTRAINT fk_maintenance_reports_site FOREIGN KEY (site_id) REFERENCES sites (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
