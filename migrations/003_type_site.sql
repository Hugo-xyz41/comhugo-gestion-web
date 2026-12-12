-- Étape 1b (complément demandé par Hugo) : type de site, pour le code couleur
-- (Vitrine = bleu léger, E-commerce = violet léger, Autre = gris).
-- Facultatif en base : les sites déjà saisis restent « à préciser » (rien n'est inventé) ;
-- le formulaire l'exige pour toute création ou modification.
ALTER TABLE sites ADD COLUMN site_type ENUM('vitrine', 'ecommerce', 'autre') NULL AFTER url;
