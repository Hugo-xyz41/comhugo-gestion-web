-- 24/12/2026, demande de Hugo : rapports automatiques de l'extension Burst Statistics, notés à la main sur la fiche du site.
-- burst_frequency : 'aucun', 'hebdomadaire', 'mensuel' ou NULL (non renseigné). burst_client_copy : 1 oui, 0 non, NULL non précisé.
ALTER TABLE sites
  ADD COLUMN burst_frequency VARCHAR(20) NULL AFTER notes,
  ADD COLUMN burst_client_copy TINYINT(1) NULL AFTER burst_frequency;
