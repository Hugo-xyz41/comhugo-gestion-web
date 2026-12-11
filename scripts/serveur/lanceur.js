// Fichier de démarrage FIXE déclaré dans cPanel (Application root : comhugo-gestion/app).
// CloudLinux mémorise le chemin réel de l'application : on ne peut donc pas y mettre un lien vers la version.
// Ce lanceur suit à chaque démarrage le lien ~/comhugo-gestion/courante vers la version active.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const versionActive = fs.realpathSync(path.join(__dirname, "..", "courante"));
require(path.join(versionActive, "demarrage.js"));
