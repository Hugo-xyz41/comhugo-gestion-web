-- Étape 6 (complément) : constructeur de pages du site au moment de l'audit (Divi, Elementor),
-- pour proposer des pistes de correction adaptées.
ALTER TABLE seo_audits ADD COLUMN builder VARCHAR(30) NULL AFTER pagespeed;
