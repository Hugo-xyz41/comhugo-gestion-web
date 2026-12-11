// Fichier de démarrage FIXE déclaré dans cPanel (Application root : comhugo-gestion/app).
// CloudLinux mémorise le chemin réel de l'application : on ne peut donc pas y mettre un lien vers la version.
// Ce lanceur suit à chaque démarrage le lien ~/comhugo-gestion/courante vers la version active.
// Il affiche à la place une page d'information si la maintenance est activée ou si aucune version n'est publiée.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const racine = path.join(__dirname, "..");
const lien = path.join(racine, "courante");
const maintenance = fs.existsSync(path.join(racine, "shared", "MAINTENANCE"));

function pageInformation(titre, texte, statutSante) {
  const page =
    '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>COM\'HUGO GESTION WEB</title></head>' +
    '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;' +
    'background:#F0F0F0;color:#110020;font-family:system-ui,sans-serif">' +
    '<main style="max-width:32rem;padding:2rem"><p style="letter-spacing:.18em;font-weight:600;font-size:.85rem">' +
    'COM\'HUGO <span style="color:#E5293A">·</span> GESTION WEB</p>' +
    `<h1 style="font-weight:600">${titre}</h1><p style="opacity:.7">${texte}</p></main></body></html>`;
  http
    .createServer((req, res) => {
      const sante = req.url === "/api/sante";
      res.writeHead(503, {
        "Content-Type": sante ? "application/json" : "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": "600",
      });
      res.end(sante ? JSON.stringify({ statut: statutSante }) : page);
    })
    .listen(process.env.PORT || 3000);
}

if (maintenance) {
  pageInformation("Maintenance en cours.", "L'application est momentanément indisponible. Merci de réessayer dans quelques minutes.", "maintenance");
} else if (fs.existsSync(lien)) {
  require(path.join(fs.realpathSync(lien), "demarrage.js"));
} else {
  pageInformation("Aucune version n'est encore publiée.", "L'application apparaîtra ici après la première publication.", "aucune version publiée");
}
