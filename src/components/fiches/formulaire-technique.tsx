"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, ZoneTexte, type EtatFormulaire } from "@/components/formulaire";
import type { Apercu } from "@/lib/metier/technique";
import { CadreFormulaire, Grille, type ActionFormulaire } from "./commun";

/** Formulaires de la fiche technique d'un site (étape 5). */

const OUI_NON = [
  { valeur: "", libelle: "— Non renseigné —" },
  { valeur: "oui", libelle: "Oui" },
  { valeur: "non", libelle: "Non" },
];

function Retour({ etat }: { etat: EtatFormulaire }) {
  if (etat.erreur) return <Alerte>{etat.erreur}</Alerte>;
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  return null;
}

function Groupe({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-5">
      <legend className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-encre-45">{titre}</legend>
      {children}
    </fieldset>
  );
}

export function FormulaireProfil({ action, initial, annuler }: { action: ActionFormulaire; initial: Record<string, string>; annuler: string }) {
  return (
    <CadreFormulaire action={action} initial={initial} annuler={annuler} bouton="Enregistrer la fiche">
      {(valeur, erreur) => {
        const champ = (name: string, libelle: string, aide?: string, max = 150) => (
          <Champ libelle={libelle} name={name} defaultValue={valeur(name)} erreur={erreur(name)} maxLength={max} autoComplete="off" aide={aide} />
        );
        const ouiNon = (name: string, libelle: string) => (
          <Liste libelle={libelle} name={name} defaultValue={valeur(name)} erreur={erreur(name)} options={OUI_NON} />
        );
        return (
          <>
            <Groupe titre="Environnement">
              <Grille>
                {champ("cms", "CMS", "WordPress, Shopify, PrestaShop…", 60)}
                {champ("wp_version", "Version de WordPress", undefined, 30)}
              </Grille>
              <Grille>
                {champ("theme", "Thème")}
                {champ("theme_version", "Version du thème", undefined, 30)}
              </Grille>
              <Grille>
                {champ("constructeur", "Constructeur de pages", "Divi, Elementor, Gutenberg…", 100)}
                {champ("php_version", "Version PHP", undefined, 30)}
              </Grille>
              <Grille>
                {champ("base_version", "MySQL ou MariaDB", "Exemple : MariaDB 10.6.20", 60)}
                {champ("serveur", "Serveur", "Apache, LiteSpeed, Nginx…")}
              </Grille>
              <Grille>
                {champ("hebergeur", "Hébergeur")}
                {champ("type_hebergement", "Type d'hébergement", "Mutualisé, VPS, dédié, cloud…", 100)}
              </Grille>
              <Grille>
                {champ("domaine", "Nom de domaine", undefined, 253)}
                {champ("registrar", "Registrar")}
              </Grille>
            </Groupe>

            <Groupe titre="Sécurité">
              <Grille>
                {ouiNon("ssl_actif", "Certificat SSL actif")}
                <Champ libelle="Expiration du certificat" name="ssl_expire_le" type="date" defaultValue={valeur("ssl_expire_le")} erreur={erreur("ssl_expire_le")}
                  aide="Facultatif : le contrôle de nuit relève la date réelle sur le site." />
              </Grille>
              <Grille>
                {champ("parefeu", "Pare-feu", undefined, 200)}
                {champ("antispam", "Protection anti-spam", undefined, 200)}
              </Grille>
              <Grille>
                {champ("extension_securite", "Plugin de sécurité", "Wordfence, SecuPress, iThemes…", 200)}
                {ouiNon("double_authentification", "Double authentification")}
              </Grille>
              <Grille>
                {ouiNon("sauvegardes_auto", "Sauvegardes automatiques")}
                {champ("frequence_sauvegardes", "Fréquence des sauvegardes", "Quotidienne, hebdomadaire…", 100)}
              </Grille>
              <Grille>
                <Champ libelle="Dernière sauvegarde vérifiée" name="derniere_sauvegarde" type="date" defaultValue={valeur("derniere_sauvegarde")}
                  erreur={erreur("derniere_sauvegarde")} aide="Date à laquelle vous avez vérifié qu'une sauvegarde existe et est restaurable." />
                {champ("protection_admin", "Protection des accès administrateurs", "URL de connexion modifiée, limitation des tentatives…", 300)}
              </Grille>
              <ZoneTexte libelle="Autres dispositifs de sécurité" name="autres_securite" rows={3} maxLength={3000} defaultValue={valeur("autres_securite")}
                erreur={erreur("autres_securite")} />
            </Groupe>

            <Groupe titre="Accès">
              <Champ libelle="Où trouver les accès" name="reference_acces" maxLength={300} defaultValue={valeur("reference_acces")} erreur={erreur("reference_acces")}
                autoComplete="off" aide="Seulement l'emplacement dans votre gestionnaire de mots de passe (ex. « Bitwarden › Clients › Boulangerie »). Jamais de mot de passe ici." />
              <ZoneTexte libelle="Notes techniques" name="notes" rows={4} maxLength={5000} defaultValue={valeur("notes")} erreur={erreur("notes")} />
            </Groupe>

            <label className="flex items-start gap-3 rounded-lg bg-fond px-4 py-3 text-sm">
              <input type="checkbox" name="verifiee" value="oui" defaultChecked={valeur("verifiee") === "oui"} className="mt-0.5 size-4 accent-[#110020]" />
              <span>
                <strong className="font-semibold">J&apos;ai vérifié toute la fiche aujourd&apos;hui</strong>
                <span className="block text-encre-70">La date de vérification est mise à jour (sinon, elle reste inchangée).</span>
              </span>
            </label>
          </>
        );
      }}
    </CadreFormulaire>
  );
}

/** Bouton d'action simple (« Marquer vérifiée », « Contrôler maintenant »), avec son message de retour. */
export function BoutonTechnique({ action, children, enCours }: { action: ActionFormulaire; children: React.ReactNode; enCours: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="space-y-3">
      <Retour etat={etat} />
      <BoutonEnvoi enCours={enCours} variante="secondaire">{children}</BoutonEnvoi>
    </form>
  );
}

type EtatSante = EtatFormulaire & { apercu?: Apercu; texte?: string };

function ListeApercu({ titre, elements }: { titre: string; elements: React.ReactNode[] }) {
  if (!elements.length) return null;
  return (
    <div>
      <p className="mb-1 font-semibold">{titre}</p>
      <ul className="list-disc space-y-0.5 pl-5 text-encre-70">{elements.map((e, i) => <li key={i}>{e}</li>)}</ul>
    </div>
  );
}

/** « Coller les infos Santé du site » : aperçu des changements, puis « Appliquer ». */
export function FormulaireSante({ action }: { action: (etat: EtatSante, donnees: FormData) => Promise<EtatSante> }) {
  const [etat, envoyer] = useActionState(action, {} as EtatSante);
  const a = etat.apercu;
  const rien = a && !a.champs.length && !a.ajoutees.length && !a.modifiees.length && !a.retirees.length;
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
      <Retour etat={etat} />
      {a ? (
        <>
          <input type="hidden" name="sante" value={etat.texte ?? ""} />
          <input type="hidden" name="etape" value="appliquer" />
          <div className="space-y-3 rounded-lg border border-filet bg-fond px-4 py-4 text-sm">
            <p className="font-semibold">Voici ce qui va changer :</p>
            {rien && <p className="text-encre-70">Rien de nouveau : la fiche est déjà à jour. Appliquer marquera seulement la fiche vérifiée aujourd&apos;hui.</p>}
            <ListeApercu titre="Informations" elements={a.champs.map((c) => <>{c.libelle} : {c.avant ? <><s>{c.avant}</s> → </> : null}<strong>{c.apres}</strong></>)} />
            <ListeApercu titre={`Extensions ajoutées (${a.ajoutees.length})`} elements={a.ajoutees.map((e) => <>{e.nom} {e.version}{e.active ? "" : " (inactive)"}</>)} />
            <ListeApercu titre={`Extensions mises à jour (${a.modifiees.length})`} elements={a.modifiees.map((e) => <>{e.nom} : {e.avant} → <strong>{e.apres}</strong></>)} />
            <ListeApercu titre={`Extensions retirées, absentes du texte collé (${a.retirees.length})`} elements={a.retirees.map((n) => <>{n} (ses commentaires seront perdus)</>)} />
            {a.inchangees > 0 && <p className="text-encre-45">{a.inchangees} extension(s) inchangée(s).</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <BoutonEnvoi enCours="Enregistrement…">Appliquer à la fiche</BoutonEnvoi>
            <a href="" className="text-sm font-semibold underline underline-offset-4">Annuler</a>
          </div>
        </>
      ) : (
        <>
          <ZoneTexte libelle="Infos « Santé du site »" name="sante" rows={8} defaultValue={etat.texte ?? ""} spellCheck={false}
            style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }}
            aide="Dans WordPress : Outils › Santé du site › onglet Infos › « Copier les infos du site dans le presse-papiers », puis collez ici. Rien n'est enregistré avant votre confirmation." />
          <input type="hidden" name="etape" value="apercu" />
          <BoutonEnvoi enCours="Lecture…" variante="secondaire">Voir les changements</BoutonEnvoi>
        </>
      )}
    </form>
  );
}

export function FormulaireExtension({ action, initial, annuler, bouton }: { action: ActionFormulaire; initial: Record<string, string>; annuler: string; bouton: string }) {
  return (
    <CadreFormulaire action={action} initial={initial} annuler={annuler} bouton={bouton}>
      {(valeur, erreur) => (
        <>
          <Grille>
            <Champ libelle="Nom de l'extension" name="nom" required maxLength={200} defaultValue={valeur("nom")} erreur={erreur("nom")} autoComplete="off" />
            <Champ libelle="Version" name="version" maxLength={50} defaultValue={valeur("version")} erreur={erreur("version")} autoComplete="off" />
          </Grille>
          <Grille>
            <Liste libelle="Statut" name="active" defaultValue={valeur("active") || "oui"} erreur={erreur("active")}
              options={[{ valeur: "oui", libelle: "Active" }, { valeur: "non", libelle: "Inactive" }]} />
            <Champ libelle="Dernière vérification" name="verifiee_le" type="date" defaultValue={valeur("verifiee_le")} erreur={erreur("verifiee_le")} />
          </Grille>
          <Champ libelle="Identifiant dans l'annuaire wordpress.org (facultatif)" name="identifiant" maxLength={200} defaultValue={valeur("identifiant")}
            erreur={erreur("identifiant")} autoComplete="off"
            aide="Trouvé automatiquement la nuit. À corriger seulement si l'extension a été confondue : c'est la fin de son adresse wordpress.org/plugins/…/ (ex. contact-form-7)." />
          <ZoneTexte libelle="Commentaires" name="commentaires" rows={3} maxLength={2000} defaultValue={valeur("commentaires")} erreur={erreur("commentaires")} />
        </>
      )}
    </CadreFormulaire>
  );
}

function BoutonRouge({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="confirmation" value="oui" disabled={pending}
      className="inline-flex h-11 items-center justify-center rounded-lg bg-signal px-5 text-[15px] font-semibold text-white hover:bg-signal/90 disabled:opacity-60">
      {pending ? "Retrait…" : children}
    </button>
  );
}

export function BoutonRetirerExtension({ action, nom }: { action: ActionFormulaire; nom: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [confirmer, setConfirmer] = useState(false);
  return (
    <form action={envoyer} className="space-y-3">
      <Retour etat={etat} />
      {confirmer ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-encre-70">Retirer « {nom} » de la liste (extension désinstallée) ?</p>
          <BoutonRouge>Oui, retirer</BoutonRouge>
          <button type="button" onClick={() => setConfirmer(false)} className="text-sm font-semibold underline underline-offset-4">Annuler</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmer(true)} className="text-sm font-semibold text-signal underline underline-offset-4">
          Retirer cette extension…
        </button>
      )}
    </form>
  );
}

export function FormulaireReglagesTechnique({ action, initial }: { action: ActionFormulaire; initial: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
      <Retour etat={etat} />
      <Champ libelle="Fiche technique à revérifier au bout de (jours)" name="reverification" inputMode="numeric" defaultValue={etat.valeurs?.reverification ?? initial}
        erreur={etat.champs?.reverification} aide="90 jours = environ 3 mois. S'applique aussi à la dernière sauvegarde vérifiée." autoComplete="off" />
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer le délai</BoutonEnvoi>
    </form>
  );
}

/** « Site entièrement mis à jour » : case à cocher, date (aujourd'hui par défaut) et petite note de suivi. */
export function FormulaireMiseAJour({ action, aujourdhui }: { action: ActionFormulaire; aujourdhui: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const reussi = Boolean(etat.message);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
      <Retour etat={etat} />
      <label className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-[15px] font-semibold ${etat.champs?.confirme ? "border-signal" : "border-filet"}`}>
        <input type="checkbox" name="confirme" value="oui" defaultChecked={!reussi && etat.valeurs?.confirme === "oui"} className="mt-0.5 size-5 accent-[#110020]" />
        <span>
          Site entièrement mis à jour
          <span className="block text-[13px] font-normal text-encre-45">WordPress, thème, extensions… vérifiés et mis à jour à la main.</span>
        </span>
      </label>
      {etat.champs?.confirme && <p className="text-sm text-signal">{etat.champs.confirme}</p>}
      <Grille>
        <Champ libelle="Date de la mise à jour" name="date" type="date" max={aujourdhui} defaultValue={reussi ? aujourdhui : (etat.valeurs?.date ?? aujourdhui)} erreur={etat.champs?.date} />
      </Grille>
      <ZoneTexte libelle="Note (facultative)" name="note" rows={3} maxLength={2000} defaultValue={reussi ? "" : (etat.valeurs?.note ?? "")} erreur={etat.champs?.note}
        placeholder="Ex. : WordPress 6.7.1, Divi 4.27, 12 extensions ; WooCommerce reporté (incompatibilité à vérifier)." />
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer la mise à jour</BoutonEnvoi>
    </form>
  );
}
