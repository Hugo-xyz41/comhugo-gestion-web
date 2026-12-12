#!/usr/bin/env bash
# Fiches de démonstration pour essayer l'application — PRÉPRODUCTION UNIQUEMENT (refusé ailleurs).
#   donnees-test.sh            crée 4 clients « TEST · … » avec contacts et sites (si absents)
#   donnees-test.sh --effacer  supprime toutes les fiches « TEST · … » et leur historique
# Adresses fictives : domaines réservés .example et numéros réservés à la fiction (01 99 00 …).
set -euo pipefail
umask 077
. "$HOME/comhugo-gestion/bin/acces-base.sh"

ENV_APP="$(grep -E '^APP_ENV=' "$RACINE/shared/.env" | cut -d= -f2-)"
[ "$ENV_APP" = "preproduction" ] || { echo "Refusé : réservé à la préproduction (APP_ENV=$ENV_APP)."; exit 1; }

if [ "${1:-}" = "--effacer" ]; then
  sql <<'SQL'
CREATE TEMPORARY TABLE t_clients AS SELECT id FROM clients WHERE name LIKE 'TEST · %';
CREATE TEMPORARY TABLE t_entites AS
  SELECT id FROM t_clients
  UNION SELECT id FROM contacts WHERE client_id IN (SELECT id FROM t_clients)
  UNION SELECT id FROM sites WHERE client_id IN (SELECT id FROM t_clients);
DELETE FROM activity_log WHERE entity_id IN (SELECT id FROM t_entites);
DELETE FROM sites WHERE client_id IN (SELECT id FROM t_clients);
DELETE FROM contacts WHERE client_id IN (SELECT id FROM t_clients);
DELETE FROM clients WHERE id IN (SELECT id FROM t_clients);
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

INSERT INTO activity_log (action, entity_type, entity_id, details, created_at) VALUES
  ('client_cree', 'client', @c1, JSON_OBJECT('libelle', 'TEST · Boulangerie Martin', 'source', 'donnees-test'), @t),
  ('client_cree', 'client', @c2, JSON_OBJECT('libelle', 'TEST · Cabinet Durand Avocats', 'source', 'donnees-test'), @t),
  ('client_cree', 'client', @c3, JSON_OBJECT('libelle', 'TEST · Atelier Lefèvre', 'source', 'donnees-test'), @t),
  ('client_cree', 'client', @c4, JSON_OBJECT('libelle', 'TEST · Association Les Jardins', 'source', 'donnees-test'), @t);
SQL
echo "Fiches TEST créées : $(sql -e "SELECT COUNT(*) FROM clients WHERE name LIKE 'TEST · %'") clients, $(sql -e "SELECT COUNT(*) FROM sites s JOIN clients c ON c.id = s.client_id WHERE c.name LIKE 'TEST · %'") sites."
