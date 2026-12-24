-- 24/12/2026, demande de Hugo : date de la dernière archive (copie complète) du site, notée à la main.
-- Sur le serveur (WP Tiger) et sur l'ordinateur de Hugo. Multisite : portées par le site principal (une seule installation à archiver).
ALTER TABLE sites
  ADD COLUMN backup_server_on DATE NULL AFTER burst_client_copy,
  ADD COLUMN backup_local_on DATE NULL AFTER backup_server_on;
