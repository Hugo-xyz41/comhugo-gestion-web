-- Étape 6 (complément) : détail page par page de chaque contrôle (ce qui a été trouvé, correctif proposé).
ALTER TABLE seo_issues ADD COLUMN details JSON NULL AFTER pages;
