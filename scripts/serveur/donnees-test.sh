#!/usr/bin/env bash
# Fiches de démonstration pour essayer l'application — PRÉPRODUCTION UNIQUEMENT (refusé ailleurs).
#   donnees-test.sh            crée 4 clients « TEST · … » avec contacts, sites et prestations (si absents)
#   donnees-test.sh --effacer  supprime toutes les fiches « TEST · … », leurs prestations, devis, PDF, e-mails et historique
# Les échéances sont calculées à partir de la date du jour, pour que le calendrier ait toujours de quoi montrer.
# Les formules de maintenance ne sont PAS remplies (c'est Hugo qui les saisit).
# Adresses fictives : domaines réservés .example et numéros réservés à la fiction (01 99 00 …).
set -euo pipefail
umask 077
. "$HOME/comhugo-gestion/bin/acces-base.sh"

ENV_APP="$(grep -E '^APP_ENV=' "$RACINE/shared/.env" | cut -d= -f2-)"
[ "$ENV_APP" = "preproduction" ] || { echo "Refusé : réservé à la préproduction (APP_ENV=$ENV_APP)."; exit 1; }

if [ "${1:-}" = "--effacer" ]; then
  REQ_DEVIS="SELECT q.id FROM quotes q JOIN service_periods p ON p.id = q.period_id JOIN services sv ON sv.id = p.service_id
             JOIN sites s ON s.id = sv.site_id JOIN clients c ON c.id = s.client_id WHERE c.name LIKE 'TEST · %'"
  # PDF déposés pendant les essais : fichiers supprimés du dossier, puis lignes de la base.
  for nom in $(sql -e "SELECT stored_name FROM attachments WHERE entity_type = 'devis' AND entity_id IN ($REQ_DEVIS)"); do
    case "$nom" in *[!0-9a-f.-]*|"") ;; *) rm -f "$RACINE/shared/fichiers/$nom" ;; esac
  done
  sql <<SQL
CREATE TEMPORARY TABLE t_clients AS SELECT id FROM clients WHERE name LIKE 'TEST · %';
CREATE TEMPORARY TABLE t_services AS
  SELECT sv.id FROM services sv JOIN sites s ON s.id = sv.site_id WHERE s.client_id IN (SELECT id FROM t_clients);
CREATE TEMPORARY TABLE t_periodes AS SELECT id FROM service_periods WHERE service_id IN (SELECT id FROM t_services);
CREATE TEMPORARY TABLE t_devis AS SELECT id FROM quotes WHERE period_id IN (SELECT id FROM t_periodes);
CREATE TEMPORARY TABLE t_entites AS
  SELECT id FROM t_clients
  UNION SELECT id FROM contacts WHERE client_id IN (SELECT id FROM t_clients)
  UNION SELECT id FROM sites WHERE client_id IN (SELECT id FROM t_clients)
  UNION SELECT id FROM t_services UNION SELECT id FROM t_periodes UNION SELECT id FROM t_devis;
DELETE FROM activity_log WHERE entity_id IN (SELECT id FROM t_entites)
   OR JSON_VALUE(details, '\$.client_id') IN (SELECT id FROM t_clients);
CREATE TEMPORARY TABLE t_emails AS
  SELECT id FROM outbound_emails WHERE client_id IN (SELECT id FROM t_clients) OR period_id IN (SELECT id FROM t_periodes);
INSERT INTO t_emails SELECT id FROM outbound_emails WHERE prospect_id IN (SELECT id FROM prospects WHERE company_name LIKE 'TEST · %');
DELETE FROM activity_log WHERE entity_type = 'email' AND entity_id IN (SELECT id FROM t_emails);
UPDATE outbound_emails SET resend_of = NULL WHERE id IN (SELECT id FROM t_emails);
DELETE FROM outbound_emails WHERE id IN (SELECT id FROM t_emails);
DELETE FROM quotes WHERE id IN (SELECT id FROM t_devis);
DELETE FROM attachments WHERE entity_type = 'devis' AND entity_id IN (SELECT id FROM t_devis);
DELETE FROM reminders WHERE period_id IN (SELECT id FROM t_periodes);
DELETE FROM service_periods WHERE id IN (SELECT id FROM t_periodes);
DELETE FROM services WHERE id IN (SELECT id FROM t_services);
DELETE FROM sites WHERE client_id IN (SELECT id FROM t_clients);
DELETE FROM contacts WHERE client_id IN (SELECT id FROM t_clients);
UPDATE prospects SET client_id = NULL WHERE client_id IN (SELECT id FROM t_clients);
DELETE FROM clients WHERE id IN (SELECT id FROM t_clients);
-- Prospects TEST : fiches, relances (supprimées avec la fiche), historique, oppositions des adresses .example.
DELETE FROM activity_log WHERE entity_type = 'prospect' AND entity_id IN (SELECT id FROM prospects WHERE company_name LIKE 'TEST · %');
DELETE FROM activity_log WHERE JSON_VALUE(details, '\$.prospect_id') IN (SELECT id FROM prospects WHERE company_name LIKE 'TEST · %');
DELETE FROM prospects WHERE company_name LIKE 'TEST · %';
DELETE FROM suppression_list WHERE value LIKE '%.example';
INSERT INTO activity_log (action, created_at) VALUES ('donnees_test_effacees', UTC_TIMESTAMP(3));
SQL
  echo "Fiches TEST effacées. Restant : $(sql -e "SELECT COUNT(*) FROM clients WHERE name LIKE 'TEST · %'")"
  exit 0
fi

[ "$(sql -e "SELECT COUNT(*) FROM clients WHERE name LIKE 'TEST · %'")" = "0" ] \
  || { echo "Les fiches TEST existent déjà (donnees-test.sh --effacer pour les supprimer)."; exit 0; }

sql <<'SQL'
SET @c1 = UUID(), @c2 = UUID(), @c3 = UUID(), @c4 = UUID();
SET @k1 = UUID(), @k2 = UUID(), @k3 = UUID(), @k4 = UUID(), @k5 = UUID();
SET @s1 = UUID(), @s2 = UUID(), @s3 = UUID(), @s4 = UUID();
SET @t = UTC_TIMESTAMP(3);

INSERT INTO clients (id, name, name_key, status, notes, archived_at, created_at, updated_at) VALUES
  (@c1, 'TEST · Boulangerie Martin', 'test boulangerie martin', 'actif',
   'Fiche de démonstration (préproduction). Client fidèle depuis 2023.', NULL, @t, @t),
  (@c2, 'TEST · Cabinet Durand Avocats', 'test cabinet durand avocats', 'prospect',
   'Fiche de démonstration. Demande de refonte reçue en novembre.', NULL, @t, @t),
  (@c3, 'TEST · Atelier Lefèvre', 'test atelier lefevre', 'ancien', NULL, NULL, @t, @t),
  (@c4, 'TEST · Association Les Jardins', 'test association les jardins', 'inactif', NULL, @t, @t, @t);

INSERT INTO contacts (id, client_id, first_name, last_name, job_title, email, email_secondary, phone,
                      address, postal_code, city, country, notes, archived_at, created_at, updated_at) VALUES
  (@k1, @c1, 'Claire', 'Martin', 'Gérante', 'claire.martin@boulangerie-martin.example', NULL, '01 99 00 12 34',
   '12 rue des Lilas', '75011', 'Paris', 'France', 'Préfère être appelée le matin.', NULL, @t, @t),
  (@k2, @c1, 'Julien', 'Martin', 'Associé', 'julien@boulangerie-martin.example', NULL, NULL,
   NULL, NULL, NULL, NULL, NULL, NULL, @t, @t),
  (@k3, @c2, 'Sophie', 'Durand', 'Avocate associée', 'contact@cabinet-durand.example', 's.durand@cabinet-durand.example',
   '01 99 00 56 78', '4 place du Palais', '69002', 'Lyon', 'France', NULL, NULL, @t, @t),
  (@k4, @c3, 'Marc', 'Lefèvre', NULL, 'marc@atelier-lefevre.example', NULL, '01 99 00 90 12',
   NULL, NULL, 'Nantes', 'France', NULL, NULL, @t, @t),
  (@k5, @c4, 'Nadia', 'Benali', 'Présidente', 'presidence@les-jardins.example', NULL, NULL,
   NULL, NULL, NULL, NULL, NULL, NULL, @t, @t);

INSERT INTO sites (id, client_id, name, url, url_key, site_type, main_contact_id, started_on, start_kind, notes, archived_at, created_at, updated_at) VALUES
  (@s1, @c1, 'Site vitrine', 'https://www.boulangerie-martin.example', 'boulangerie-martin.example', 'vitrine', @k1, '2023-04-03', 'creation',
   'WordPress, thème sur mesure.', NULL, @t, @t),
  (@s2, @c3, 'Boutique en ligne', 'https://boutique.atelier-lefevre.example', 'boutique.atelier-lefevre.example', 'ecommerce', @k4, '2021-09-15', 'reprise',
   NULL, NULL, @t, @t),
  (@s3, @c3, 'Ancien site', 'https://atelier-lefevre.example', 'atelier-lefevre.example', 'vitrine', NULL, NULL, NULL,
   'Remplacé par la boutique.', @t, @t, @t),
  (@s4, @c1, 'Page de commande des bûches', 'https://commandes.boulangerie-martin.example', 'commandes.boulangerie-martin.example',
   'autre', @k2, '2025-11-20', 'creation', 'Page unique, ouverte en décembre.', NULL, @t, @t);

-- Prestations (tarifs fictifs de démonstration). Dates calculées à partir d'aujourd'hui (heure de Paris).
SET @v1 = UUID(), @v2 = UUID(), @v3 = UUID(), @v4 = UUID(), @v5 = UUID(), @v6 = UUID();
SET @auj = CURDATE();
SET @e1 = @auj + INTERVAL 40 DAY, @e2 = @auj + INTERVAL 80 DAY, @e3 = @auj + INTERVAL 200 DAY,
    @e4 = @auj - INTERVAL 7 DAY, @e5 = @auj + INTERVAL 20 DAY, @e6 = @auj + INTERVAL 38 DAY;
SET @f_vitrine = (SELECT id FROM maintenance_plans WHERE code = 'vitrine_standard_2'),
    @f_ecommerce = (SELECT id FROM maintenance_plans WHERE code = 'ecommerce_petite_1');

INSERT INTO services (id, site_id, kind, label, plan_id, description, started_on, status, notes, archived_at, created_at, updated_at) VALUES
  (@v1, @s1, 'hebergement_domaine', 'boulangerie-martin.example', NULL, 'Hébergement mutualisé et nom de domaine.',
   '2023-04-03', 'actif', 'Démonstration : devis envoyé, date limite de signature dépassée.', NULL, @t, @t),
  (@v2, @s1, 'maintenance', NULL, @f_vitrine, 'Mises à jour mensuelles et sauvegardes.', '2023-04-03', 'actif', NULL, NULL, @t, @t),
  (@v3, @s4, 'autre', 'Mise à jour saisonnière', NULL, 'Ouverture des commandes de fin d''année.', '2025-11-20', 'actif', NULL, NULL, @t, @t),
  (@v4, @s2, 'hebergement_domaine_maintenance', NULL, @f_ecommerce, 'Offre complète boutique.', '2021-09-15', 'actif',
   'Démonstration : échéance dépassée sans renouvellement.', NULL, @t, @t),
  (@v5, @s2, 'hebergement', 'Ancien hébergement', NULL, NULL, '2021-09-15', 'resilie', 'Démonstration : prestation résiliée.', NULL, @t, @t),
  (@v6, @s4, 'hebergement', NULL, NULL, NULL, '2024-01-10', 'actif', 'Démonstration : rappel J-15 à traiter.', NULL, @t, @t);

-- Rappels attendus au prochain calcul : J-60 (maintenance vitrine) et J-15 (hébergement).
INSERT INTO service_periods (id, service_id, starts_on, ends_on, quote_deadline, deadline_set_on, price_ht_cents, vat_rate_bp, price_ttc_cents, stage, notes, created_at, updated_at) VALUES
  (UUID(), @v1, @e1 - INTERVAL 1 YEAR + INTERVAL 1 DAY, @e1, @e1 - INTERVAL 45 DAY, @auj, 18000, 2000, 21600, 'devis_envoye', NULL, @t, @t),
  (UUID(), @v2, @e2 - INTERVAL 1 YEAR + INTERVAL 1 DAY, @e2, @e2 - INTERVAL 30 DAY, @auj, 60000, 2000, 72000, 'en_cours', 'Démonstration : remise client (catalogue 720 €).', @t, @t),
  (UUID(), @v3, @e3 - INTERVAL 1 YEAR + INTERVAL 1 DAY, @e3, @e3 - INTERVAL 30 DAY, @auj, 15000, 2000, 18000, 'en_cours', NULL, @t, @t),
  (UUID(), @v4, @e4 - INTERVAL 2 YEAR + INTERVAL 1 DAY, @e4 - INTERVAL 1 YEAR, @e4 - INTERVAL 1 YEAR - INTERVAL 30 DAY, @auj, 90000, 2000, 108000, 'confirme', NULL, @t, @t),
  (UUID(), @v4, @e4 - INTERVAL 1 YEAR + INTERVAL 1 DAY, @e4, @e4 - INTERVAL 30 DAY, @auj, 96000, 2000, 115200, 'en_cours', NULL, @t, @t),
  (UUID(), @v5, @e5 - INTERVAL 1 YEAR + INTERVAL 1 DAY, @e5, @e5 - INTERVAL 30 DAY, @auj, 9000, 2000, 10800, 'resilie', NULL, @t, @t),
  (UUID(), @v6, @e6 - INTERVAL 1 YEAR + INTERVAL 1 DAY, @e6, @e6 - INTERVAL 30 DAY, @auj, 12000, 2000, 14400, 'en_cours', NULL, @t, @t);

INSERT INTO quotes (id, period_id, number, price_ht_cents, sent_on, signed_on, attachment_id, notes, created_at, updated_at)
  SELECT UUID(), id, 'TEST-D-001', 18000, @auj - INTERVAL 5 DAY, NULL, NULL, 'Devis de démonstration.', @t, @t
    FROM service_periods WHERE service_id = @v1;

INSERT INTO activity_log (action, entity_type, entity_id, details, created_at) VALUES
  ('client_cree', 'client', @c1, JSON_OBJECT('libelle', 'TEST · Boulangerie Martin', 'source', 'donnees-test'), @t),
  ('client_cree', 'client', @c2, JSON_OBJECT('libelle', 'TEST · Cabinet Durand Avocats', 'source', 'donnees-test'), @t),
  ('client_cree', 'client', @c3, JSON_OBJECT('libelle', 'TEST · Atelier Lefèvre', 'source', 'donnees-test'), @t),
  ('client_cree', 'client', @c4, JSON_OBJECT('libelle', 'TEST · Association Les Jardins', 'source', 'donnees-test'), @t);

-- Prospects : un à contacter, un contacté il y a 8 jours (relance n° 1 à faire), un collecté il y a 4 ans sans contact (à examiner).
INSERT INTO prospects (id, company_name, name_key, first_name, last_name, job_title, email, phone, website, website_key, activity, technology, city,
                       status, source, collected_on, legal_basis, first_contacted_on, last_contact_on, client_id, notes, created_at, updated_at) VALUES
  (UUID(), 'TEST · Garage Petit', 'test garage petit', 'Luc', 'Petit', 'Gérant', 'luc@garage-petit.example', NULL, 'https://garage-petit.example',
   'garage-petit.example', 'Garage automobile', 'Wix', 'Tours', 'a_contacter', 'Site internet de l''entreprise', @auj, 'interet_legitime', NULL, NULL, NULL, NULL, @t, @t),
  (UUID(), 'TEST · Fleurs & Co', 'test fleurs et co', 'Emma', 'Roux', NULL, 'emma@fleurs-co.example', '01 99 00 77 88', 'https://fleurs-co.example',
   'fleurs-co.example', 'Fleuriste', 'WordPress', 'Blois', 'contacte', 'Salon des artisans', @auj - INTERVAL 10 DAY, 'interet_legitime',
   @auj - INTERVAL 8 DAY, @auj - INTERVAL 8 DAY, NULL, 'Démonstration : relance n° 1 à faire.', @t, @t),
  (UUID(), 'TEST · Menuiserie Ancienne', 'test menuiserie ancienne', NULL, NULL, NULL, 'contact@menuiserie-ancienne.example', NULL, NULL, NULL,
   'Menuiserie', NULL, 'Orléans', 'a_contacter', 'Annuaire professionnel', @auj - INTERVAL 4 YEAR, 'interet_legitime', NULL, NULL, NULL,
   'Démonstration : plus de 3 ans sans contact.', @t, @t);
SQL
echo "Fiches TEST créées : $(sql -e "SELECT COUNT(*) FROM clients WHERE name LIKE 'TEST · %'") clients, $(sql -e "SELECT COUNT(*) FROM sites s JOIN clients c ON c.id = s.client_id WHERE c.name LIKE 'TEST · %'") sites, $(sql -e "SELECT COUNT(*) FROM services sv JOIN sites s ON s.id = sv.site_id JOIN clients c ON c.id = s.client_id WHERE c.name LIKE 'TEST · %'") prestations."
