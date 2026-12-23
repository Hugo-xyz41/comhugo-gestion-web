-- 23/12/2026, demande de Hugo : réseaux WordPress multisite.
-- Un site membre d'un réseau pointe vers le site principal. Le contrat de maintenance et les mises à jour sont portés par le site
-- principal et valent pour tout le réseau ; sécurité, SEO, certificat et surveillance restent propres à chaque site.
ALTER TABLE sites
  ADD COLUMN network_id CHAR(36) NULL AFTER client_id,
  ADD KEY idx_sites_network (network_id),
  ADD CONSTRAINT fk_sites_network FOREIGN KEY (network_id) REFERENCES sites (id);
