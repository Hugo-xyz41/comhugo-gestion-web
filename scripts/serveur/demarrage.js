// Point d'entrée lancé par Passenger (« Application startup file » dans cPanel).
// Charge la configuration secrète partagée, puis démarre le serveur Next.js autonome.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const fichier = path.join(process.env.HOME || "", "comhugo-gestion", "shared", ".env");
if (fs.existsSync(fichier)) {
  for (const ligne of fs.readFileSync(fichier, "utf8").split("\n")) {
    const m = ligne.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const versionFichier = path.join(__dirname, "VERSION");
if (fs.existsSync(versionFichier)) process.env.VERSION_APPLICATION = fs.readFileSync(versionFichier, "utf8").trim();
process.env.TZ = process.env.TZ_METIER || "Europe/Paris";
process.env.NODE_ENV = "production";

require("./server.js");
