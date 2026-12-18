-- Rapport complet de l'audit SEO (demande de Hugo du 17/12/2026) : un seul audit, gratuit, qui regroupe
-- les contrôles SEO, l'orthographe, la cohérence des coordonnées et des liens, et les propositions d'optimisation.
-- report : contenu du rapport interactif (JSON) ; report_done : éléments cochés « fait » par Hugo.
ALTER TABLE seo_audits
  ADD COLUMN report JSON NULL,
  ADD COLUMN report_done JSON NULL;
