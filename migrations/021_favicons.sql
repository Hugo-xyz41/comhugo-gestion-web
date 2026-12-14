-- Vignette automatique : date du dernier essai de récupération du favicon d'un site (réussi ou non),
-- pour ne pas réessayer à chaque affichage (nouvel essai automatique au plus une fois par mois).
ALTER TABLE sites ADD COLUMN favicon_checked_at DATETIME(3) NULL;
