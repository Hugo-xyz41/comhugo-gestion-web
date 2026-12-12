-- Catalogue des formules selon la grille de Hugo (12/12/2026) : 4 tailles de site × 3 niveaux = 12 formules.
--   Vitrine standard (≤ 15 pages) · Vitrine importante (> 15 pages, multilingue)
--   Petite boutique (< 100 produits, < 50 commandes/mois) · Grosse boutique
--   Niveaux : 1 Essentielle · 2 Classique · 3 Premium
-- Tarifs et textes fournis par Hugo. Les textes « site vitrine » valent pour les deux tailles de vitrine.
-- Les descriptions e-commerce n'ont pas encore été fournies : elles restent vides (rien n'est inventé).
-- Un champ déjà rempli dans l'application n'est jamais écrasé (COALESCE).
-- Le tarif reste une valeur proposée : chaque prestation garde son propre prix (remises par client).

ALTER TABLE maintenance_plans
  ADD COLUMN size ENUM('standard', 'importante', 'petite', 'grosse') NULL AFTER site_type;

-- Les 6 formules existantes deviennent « vitrine standard » et « petite boutique ».
UPDATE maintenance_plans SET size = 'standard', code = CONCAT('vitrine_standard_', level) WHERE site_type = 'vitrine';
UPDATE maintenance_plans SET size = 'petite', code = CONCAT('ecommerce_petite_', level) WHERE site_type = 'ecommerce';

INSERT INTO maintenance_plans (id, code, site_type, size, level, name, created_at, updated_at) VALUES
  (UUID(), 'vitrine_importante_1', 'vitrine', 'importante', 1, 'Maintenance Essentielle – Vitrine importante', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'vitrine_importante_2', 'vitrine', 'importante', 2, 'Maintenance Classique – Vitrine importante', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'vitrine_importante_3', 'vitrine', 'importante', 3, 'Maintenance Premium – Vitrine importante', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'ecommerce_grosse_1', 'ecommerce', 'grosse', 1, 'Maintenance Essentielle – Grosse boutique', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'ecommerce_grosse_2', 'ecommerce', 'grosse', 2, 'Maintenance Classique – Grosse boutique', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  (UUID(), 'ecommerce_grosse_3', 'ecommerce', 'grosse', 3, 'Maintenance Premium – Grosse boutique', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));

ALTER TABLE maintenance_plans MODIFY size ENUM('standard', 'importante', 'petite', 'grosse') NOT NULL;

UPDATE maintenance_plans SET
  name = 'Maintenance Essentielle – Vitrine standard',
  annual_price_cents = COALESCE(annual_price_cents, 36000),
  description = COALESCE(description, 'Formule annuelle.
Offerte la 1ʳᵉ année pour tout site créé par Com''Hugo.
Renouvellement annuel par tacite reconduction.'),
  included = COALESCE(included, '- Surveillance de l''état du site et de sa disponibilité
- Sauvegarde mensuelle (base de données + fichiers)
- Mises à jour WordPress, thème et extensions
- Correction des petits bugs et liens brisés
- Restauration du site en cas de panne
- Sécurisation de base (configuration + surveillance)
- Optimisation légère (cache, base de données)
- Mises à jour d''infos ponctuelles (horaires, congés…)
- Support par mail ou téléphone, réponse sous 72h ouvrées
- Limite d''intervention : 1h/mois'),
  conditions = COALESCE(conditions, 'Non inclus :
- Modification de contenu (textes, images)
- Nouvelles fonctionnalités
- Refonte partielle ou complète
- Licences et extensions payantes'),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'vitrine_standard_1';

UPDATE maintenance_plans SET
  name = 'Maintenance Classique – Vitrine standard',
  annual_price_cents = COALESCE(annual_price_cents, 72000),
  description = COALESCE(description, 'Formule annuelle.
Renouvellement annuel par tacite reconduction.'),
  included = COALESCE(included, '- Surveillance du site et des performances
- Sauvegarde hebdomadaire, conservée 30 jours
- Mises à jour WordPress, thème et extensions
- Correction des bugs et liens brisés
- Restauration du site en cas de panne
- Sécurité renforcée (pare-feu, surveillance)
- Optimisation technique (cache, base de données)
- Ajustements responsive si nécessaire
- Modifications de contenu (textes, images)
- Contrôle SEO technique de base (balises, performances)
- Support prioritaire, réponse sous 48h ouvrées
- Limite d''intervention : 2h/mois'),
  conditions = COALESCE(conditions, 'Non inclus :
- Refonte ou modification de structure
- Nouvelles fonctionnalités
- Rédaction de contenu
- Licences et extensions payantes'),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'vitrine_standard_2';

UPDATE maintenance_plans SET
  name = 'Maintenance Premium – Vitrine standard',
  annual_price_cents = COALESCE(annual_price_cents, 144000),
  description = COALESCE(description, 'Formule annuelle.
Pour un site évolutif avec besoins techniques avancés.
Renouvellement annuel par tacite reconduction.'),
  included = COALESCE(included, '- Surveillance continue du site et des performances
- Sauvegarde quotidienne + archivage externe sécurisé
- Mises à jour WordPress, thème et extensions
- Correction des bugs et anomalies d''affichage
- Restauration du site en cas de panne
- Sécurité avancée (pare-feu, configuration renforcée)
- Optimisation des performances (cache, requêtes, base de données)
- Optimisation responsive + améliorations UI/UX
- Audit SEO technique (structure, balises)
- Modifications et ajouts de contenu (textes fournis par le client)
- Intégration de plugins et outils tiers existants
- Rapport de maintenance annuel
- Support prioritaire, réponse sous 24h ouvrées
- Limite d''intervention : 4h/mois'),
  conditions = COALESCE(conditions, 'Non inclus :
- Refonte visuelle ou structurelle complète
- Développement sur mesure
- Rédaction de contenu
- Gestion de boutique en ligne
- Licences et services premium tiers'),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'vitrine_standard_3';

UPDATE maintenance_plans SET
  name = 'Maintenance Essentielle – Vitrine importante',
  annual_price_cents = COALESCE(annual_price_cents, 48000),
  description = COALESCE(description, 'Formule annuelle.
Offerte la 1ʳᵉ année pour tout site créé par Com''Hugo.
Renouvellement annuel par tacite reconduction.'),
  included = COALESCE(included, '- Surveillance de l''état du site et de sa disponibilité
- Sauvegarde mensuelle (base de données + fichiers)
- Mises à jour WordPress, thème et extensions
- Correction des petits bugs et liens brisés
- Restauration du site en cas de panne
- Sécurisation de base (configuration + surveillance)
- Optimisation légère (cache, base de données)
- Mises à jour d''infos ponctuelles (horaires, congés…)
- Support par mail ou téléphone, réponse sous 72h ouvrées
- Limite d''intervention : 1h/mois'),
  conditions = COALESCE(conditions, 'Non inclus :
- Modification de contenu (textes, images)
- Nouvelles fonctionnalités
- Refonte partielle ou complète
- Licences et extensions payantes'),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'vitrine_importante_1';

UPDATE maintenance_plans SET
  name = 'Maintenance Classique – Vitrine importante',
  annual_price_cents = COALESCE(annual_price_cents, 96000),
  description = COALESCE(description, 'Formule annuelle.
Renouvellement annuel par tacite reconduction.'),
  included = COALESCE(included, '- Surveillance du site et des performances
- Sauvegarde hebdomadaire, conservée 30 jours
- Mises à jour WordPress, thème et extensions
- Correction des bugs et liens brisés
- Restauration du site en cas de panne
- Sécurité renforcée (pare-feu, surveillance)
- Optimisation technique (cache, base de données)
- Ajustements responsive si nécessaire
- Modifications de contenu (textes, images)
- Contrôle SEO technique de base (balises, performances)
- Support prioritaire, réponse sous 48h ouvrées
- Limite d''intervention : 2h/mois'),
  conditions = COALESCE(conditions, 'Non inclus :
- Refonte ou modification de structure
- Nouvelles fonctionnalités
- Rédaction de contenu
- Licences et extensions payantes'),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'vitrine_importante_2';

UPDATE maintenance_plans SET
  name = 'Maintenance Premium – Vitrine importante',
  annual_price_cents = COALESCE(annual_price_cents, 180000),
  description = COALESCE(description, 'Formule annuelle.
Pour un site évolutif avec besoins techniques avancés.
Renouvellement annuel par tacite reconduction.'),
  included = COALESCE(included, '- Surveillance continue du site et des performances
- Sauvegarde quotidienne + archivage externe sécurisé
- Mises à jour WordPress, thème et extensions
- Correction des bugs et anomalies d''affichage
- Restauration du site en cas de panne
- Sécurité avancée (pare-feu, configuration renforcée)
- Optimisation des performances (cache, requêtes, base de données)
- Optimisation responsive + améliorations UI/UX
- Audit SEO technique (structure, balises)
- Modifications et ajouts de contenu (textes fournis par le client)
- Intégration de plugins et outils tiers existants
- Rapport de maintenance annuel
- Support prioritaire, réponse sous 24h ouvrées
- Limite d''intervention : 4h/mois'),
  conditions = COALESCE(conditions, 'Non inclus :
- Refonte visuelle ou structurelle complète
- Développement sur mesure
- Rédaction de contenu
- Gestion de boutique en ligne
- Licences et services premium tiers'),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'vitrine_importante_3';

UPDATE maintenance_plans SET
  name = 'Maintenance Essentielle – Petite boutique',
  annual_price_cents = COALESCE(annual_price_cents, 84000),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'ecommerce_petite_1';

UPDATE maintenance_plans SET
  name = 'Maintenance Classique – Petite boutique',
  annual_price_cents = COALESCE(annual_price_cents, 144000),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'ecommerce_petite_2';

UPDATE maintenance_plans SET
  name = 'Maintenance Premium – Petite boutique',
  annual_price_cents = COALESCE(annual_price_cents, 264000),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'ecommerce_petite_3';

UPDATE maintenance_plans SET
  name = 'Maintenance Essentielle – Grosse boutique',
  annual_price_cents = COALESCE(annual_price_cents, 108000),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'ecommerce_grosse_1';

UPDATE maintenance_plans SET
  name = 'Maintenance Classique – Grosse boutique',
  annual_price_cents = COALESCE(annual_price_cents, 192000),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'ecommerce_grosse_2';

UPDATE maintenance_plans SET
  name = 'Maintenance Premium – Grosse boutique',
  annual_price_cents = COALESCE(annual_price_cents, 360000),
  updated_at = UTC_TIMESTAMP(3)
 WHERE code = 'ecommerce_grosse_3';
