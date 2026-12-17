import { echapperHtml } from "@/lib/emails/format";
import { formaterDate } from "@/lib/metier/validation";
import type { ContenuAudit } from "./contenu";
import { STYLE_RAPPORT } from "./style-rapport";

/**
 * Rapport interactif d'un audit approfondi (même présentation que le rapport fait à la main pour La Fabrique) :
 * cases à cocher, filtres, boutons Copier, compteurs de caractères, progression.
 * - dans l'application : les cases cochées sont enregistrées dans la base (retrouvées sur tout ordinateur) ;
 * - en fichier téléchargé : elles restent dans le navigateur qui l'ouvre.
 * Tout texte venant du site ou de l'IA est échappé : seuls **gras** et `code` sont mis en forme.
 */

export type ModeRapport = { mode: "application"; auditId: string; coches: string[]; retour: string } | { mode: "fichier"; cle: string };

/** JSON placé dans une balise <script> sans pouvoir la refermer. */
const jsonSur = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export function rapportHtml(c: ContenuAudit, mode: ModeRapport): string {
  const e = echapperHtml;
  const hote = (() => {
    try {
      return new URL(c.site.url).hostname.replace(/^www\./, "");
    } catch {
      return c.site.nom;
    }
  })();
  const date = formaterDate(c.date);
  const reglages = mode.mode === "application" ? { mode: "app", id: mode.auditId, coches: mode.coches } : { mode: "fichier", cle: mode.cle, coches: [] };
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Audit ${e(c.site.nom)} — ${e(date)} — Com'Hugo</title>
<style>
${STYLE_RAPPORT}
</style>
</head>
<body>
${mode.mode === "application" ? `<div class="topbar"><div class="wrap"><a href="${e(mode.retour)}">← Retour à l'application</a><span>Les cases cochées sont enregistrées.</span><a class="dl" href="?fichier=1">Télécharger le rapport (HTML)</a></div></div>` : ""}
<header class="hero">
  <div class="wrap">
    <div>
      <span class="kicker">🔎 Audit approfondi du <b>${e(date)}</b> · Com'Hugo</span>
      <h1>${e(hote)}<br><span>correctifs &amp; boost SEO</span></h1>
      <p class="lead">${c.pages.length} page${c.pages.length > 1 ? "s" : ""} analysée${c.pages.length > 1 ? "s" : ""} : contenu, coordonnées, liens, RGPD, données structurées et SEO. ${mode.mode === "application" ? "Cochez au fur et à mesure : la progression est enregistrée dans l'application." : "Cochez au fur et à mesure : la progression est enregistrée dans ce navigateur."}</p>
      ${c.resume ? `<p class="resume" id="resume"></p>` : ""}
      <div class="stats" id="stats"></div>
    </div>
    <div>
      <div class="ring">
        <svg width="210" height="210" viewBox="0 0 210 210" aria-hidden="true">
          <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#00bcd4"/><stop offset="1" stop-color="#7b61ff"/></linearGradient></defs>
          <circle cx="105" cy="105" r="88" fill="none" stroke="#e8ebf3" stroke-width="18"/>
          <circle id="arc" cx="105" cy="105" r="88" fill="none" stroke="url(#g)" stroke-width="18" stroke-linecap="round" stroke-dasharray="553" stroke-dashoffset="553" style="transition: stroke-dashoffset .6s ease"/>
        </svg>
        <div class="lbl"><div><b id="pct">0%</b><span id="cnt">0 / 0 fait</span></div></div>
      </div>
      <p class="ring msg" id="msg" style="width:auto;height:auto;text-align:center"></p>
    </div>
  </div>
</header>

<nav class="bar">
  <div class="wrap" id="filters">
    <button class="chip on" data-f="all">Tout</button>
    <button class="chip" data-f="urgent">🚨 Urgent</button>
    <button class="chip" data-f="fix">✏️ Correctifs</button>
    <button class="chip" data-f="check">🔍 À vérifier</button>
    <button class="chip" data-f="seo">🚀 SEO</button>
    <span class="sp"></span>
    <label class="toggle"><input type="checkbox" id="hideDone"><i></i>Masquer ce qui est fait</label>
  </div>
</nav>

<main class="wrap">
  <section class="blk" id="sec-urgent">
    <div class="sh"><div class="em" style="background:var(--red-soft)">🚨</div><div><h2>À corriger en premier</h2><p>Bloquant pour les visiteurs, les GPS ou la conformité RGPD.</p></div></div>
    <div id="list-urgent"></div>
  </section>
  <section class="blk" id="sec-fix">
    <div class="sh"><div class="em" style="background:var(--amber-soft)">✏️</div><div><h2>Correctifs de contenu</h2><p>Fautes, incohérences et oublis, page par page.</p></div></div>
    <div id="list-fix"></div>
  </section>
  <section class="blk" id="sec-check">
    <div class="sh"><div class="em" style="background:var(--violet-soft)">🔍</div><div><h2>À vérifier avec le client</h2><p>Peut-être voulu, peut-être une erreur : à trancher.</p></div></div>
    <div id="list-check"></div>
  </section>
  <section class="blk" id="sec-seo">
    <div class="sh"><div class="em" style="background:var(--cyan-soft)">🚀</div><div><h2>Optimisations SEO</h2><p>Classées par impact (<span style="color:var(--violet)">●</span>) et par effort (<span style="color:var(--cyan)">●</span>). Commencez par « gros impact, petit effort ».</p></div></div>
    <div id="list-seo"></div>
  </section>
  <section class="blk" id="sec-good">
    <div class="sh"><div class="em" style="background:var(--green-soft)">✅</div><div><h2>Ce qui va déjà bien</h2><p>Constaté pendant l'analyse, rien à faire.</p></div></div>
    <div class="good" id="list-good"></div>
  </section>
</main>

<footer>Audit réalisé par Com'Hugo · comhugo.xyz — pages lues le ${e(date)} comme un visiteur, sans connexion au site.<br>Contrôles automatiques et analyse du contenu par IA (Claude) : chaque correction citée a été retrouvée telle quelle sur le site${c.ecartees ? ` (${c.ecartees} proposition${c.ecartees > 1 ? "s" : ""} écartée${c.ecartees > 1 ? "s" : ""} faute de correspondance)` : ""}. À relire avant d'appliquer.</footer>
<div class="toast" id="toast" role="status"></div>

<script>
const DATA = ${jsonSur(c)};
const MODE = ${jsonSur(reglages)};
${SCRIPT}
</script>
</body>
</html>`;
}

/** Script du rapport (repris du rapport La Fabrique) : tout passe par esc() puis fmt() (gras et code seulement). */
const SCRIPT = String.raw`
let done = {};
if (MODE.mode === 'app') MODE.coches.forEach(id => { done[id] = true; });
else { try { done = JSON.parse(localStorage.getItem(MODE.cle)) || {}; } catch (e) {} }
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\x60([^\x60]+)\x60/g, '<code>$1</code>');
const COLORS = { urgent: 'var(--red)', important: 'var(--amber)', bonus: 'var(--cyan)' };
const PRIO = { urgent: 'Urgent', important: 'Important', bonus: 'Bonus' };
const CLIP = [];
const clip = t => { CLIP.push(t); return CLIP.length - 1; };

function save(id, fait) {
  if (MODE.mode === 'app') {
    fetch('/audits/' + MODE.id + '/coches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ element: id, fait: fait }) })
      .then(r => { if (!r.ok) throw new Error(); })
      .catch(() => toast('⚠️ Non enregistré : vérifiez la connexion'));
  } else { try { localStorage.setItem(MODE.cle, JSON.stringify(done)); } catch (e) {} }
}

function blocksHtml(blocks) {
  return (blocks || []).map(b => {
    if (b.k === 'swap') return '<div class="swap"><div class="b">' + esc(b.before) + '</div><div class="to">→</div><div class="a">' + esc(b.after) + '</div><button class="cp" data-c="' + clip(b.after) + '">Copier</button></div>';
    if (b.k === 'text') return '<div class="txt"><div class="lab">' + esc(b.label) + '<button class="cp" data-c="' + clip(b.text) + '">Copier</button></div>' + esc(b.text).replace(/\n/g, '<br>') + '</div>';
    if (b.k === 'code') return '<div class="codebox"><div class="lab">' + esc(b.label) + '<button class="cp" data-c="' + clip(b.code) + '">Copier</button></div><pre>' + esc(b.code) + '</pre></div>';
    if (b.k === 'steps') return '<ol class="steps">' + b.steps.map(s => '<li>' + fmt(s) + '</li>').join('') + '</ol>';
    return '';
  }).join('');
}
const source = s => '<span class="tag src' + (s === 'ia' ? ' ia' : '') + '">' + (s === 'ia' ? 'IA' : 'Contrôle auto') + '</span>';

function card(it) {
  const d = document.createElement('div');
  d.className = 'item' + (done[it.id] ? ' done' : '');
  d.dataset.id = it.id; d.dataset.type = it.type; d.dataset.prio = it.prio;
  d.style.setProperty('--c', it.type === 'check' ? 'var(--violet)' : COLORS[it.prio]);
  d.innerHTML =
    '<div class="head"><button class="check" title="Marquer comme fait" aria-label="Marquer comme fait">✓</button>' +
    '<div><div class="ttl">' + esc(it.title) + '</div><div class="meta">' +
    (it.type === 'check' ? '<span class="tag check">À vérifier</span>' : '<span class="tag ' + it.prio + '">' + PRIO[it.prio] + '</span>') +
    '<span class="tag cat">' + esc(it.cat) + '</span>' + source(it.source) + '</div></div><span class="arrow">▾</span></div>' +
    '<div class="body">' +
    (it.where ? '<p class="where"><b>📍 Où</b><span>' + fmt(it.where) + '</span></p>' : '') +
    (it.why ? '<p class="why">' + fmt(it.why) + '</p>' : '') + blocksHtml(it.blocks) + '</div>';
  return d;
}

function dots(n) { return '●'.repeat(n) + '○'.repeat(3 - n); }

function seoCard(s) {
  const d = document.createElement('div');
  d.className = 'item seo' + (done[s.id] ? ' done' : '');
  d.dataset.id = s.id; d.dataset.type = 'seo'; d.dataset.prio = s.impact === 3 ? 'important' : 'bonus';
  d.style.setProperty('--c', s.impact === 3 ? 'var(--violet)' : 'var(--cyan)');
  let extra = blocksHtml(s.blocks);
  if (s.donnees && DATA.donnees.length) {
    const notes = DATA.donnees.filter(x => x.note).map(x => '<b>' + esc(x.label) + '</b> : ' + esc(x.note));
    if (notes.length) extra += '<div class="note">⚠️ À confirmer avant de coller : ' + notes.join(' · ') + '</div>';
    extra += '<div class="tabs">' + DATA.donnees.map((x, i) => '<button data-ld="' + i + '"' + (i ? '' : ' class="on"') + '>' + esc(x.label) + '</button>').join('') + '</div>';
    extra += DATA.donnees.map((x, i) => '<div class="codebox" data-ldbox="' + i + '"' + (i ? ' style="display:none"' : '') + '><div class="lab">Module Code en bas de la page ' + (x.page === '/' ? "d'accueil" : esc(x.page)) +
      '<button class="cp" data-c="' + clip(x.code) + '">Copier le bloc</button></div><pre>' + esc(x.code) + '</pre></div>').join('');
  }
  if (s.titres) {
    extra += DATA.titles.map(t =>
      '<div class="trow"><div class="pg">' + (t.page === '/' ? 'Accueil (/)' : esc(t.page)) + '</div>' +
      (t.cur ? '<div class="old">' + esc(t.cur) + ' (' + t.cur.length + ' car.)</div>' : '<div class="old">(pas de balise title)</div>') +
      '<div class="line"><input data-cnt="60" value="' + esc(t.new) + '" aria-label="Nouveau titre"><span class="cnt"></span><button class="cp" data-live>Copier</button></div>' +
      (t.newd ? (t.curd ? '<div class="old">' + esc(t.curd) + ' (' + t.curd.length + ' car.)</div>' : '<div class="old">(pas de meta description)</div>') +
        '<div class="line"><textarea rows="2" data-cnt="155" aria-label="Nouvelle description">' + esc(t.newd) + '</textarea><span class="cnt"></span><button class="cp" data-live>Copier</button></div>' : '') +
      '</div>').join('');
  }
  d.innerHTML =
    '<div class="head"><button class="check" title="Marquer comme fait" aria-label="Marquer comme fait">✓</button>' +
    '<div><div class="ttl">' + esc(s.title) + '</div><div class="meta">' + source(s.source) + '</div></div>' +
    '<div class="score"><span class="imp" title="Impact">Impact <span class="dots">' + dots(s.impact) + '</span></span><span class="eff" title="Effort">Effort <span class="dots">' + dots(s.effort) + '</span></span></div>' +
    '<span class="arrow">▾</span></div>' +
    '<div class="body">' + (s.why ? '<p class="why">' + fmt(s.why) + '</p>' : '') + (s.how ? '<div class="how"><b>Comment faire</b>' + fmt(s.how) + '</div>' : '') + extra + '</div>';
  return d;
}

/* Rendu */
if ($('resume')) $('resume').innerHTML = fmt(DATA.resume);
DATA.items.filter(i => i.prio === 'urgent' && i.type === 'fix').forEach(i => $('list-urgent').appendChild(card(i)));
DATA.items.filter(i => i.prio !== 'urgent' && i.type === 'fix').forEach(i => $('list-fix').appendChild(card(i)));
DATA.items.filter(i => i.type === 'check').forEach(i => $('list-check').appendChild(card(i)));
DATA.seo.slice().sort((a, b) => (b.impact - b.effort) - (a.impact - a.effort) || b.impact - a.impact).forEach(s => $('list-seo').appendChild(seoCard(s)));
DATA.good.forEach(g => { const d = document.createElement('div'); d.innerHTML = '<b>' + esc(g.title) + '</b>' + fmt(g.detail); $('list-good').appendChild(d); });
['urgent', 'fix', 'check', 'seo', 'good'].forEach(k => { if (!$('list-' + k).children.length) $('list-' + k).innerHTML = '<p class="why">Rien à signaler.</p>'; });

/* Compteurs de caractères */
function counter(el) {
  const max = +el.dataset.cnt, n = el.value.length, c = el.parentElement.querySelector('.cnt');
  c.textContent = n + ' / ' + max;
  c.className = 'cnt ' + (n > max ? 'ko' : n < max * 0.6 ? 'mid' : 'ok');
}
document.querySelectorAll('[data-cnt]').forEach(el => { counter(el); el.addEventListener('input', () => counter(el)); });

/* Ouverture, coche, copie, onglets */
document.addEventListener('click', e => {
  const cp = e.target.closest('.cp');
  if (cp) {
    e.stopPropagation();
    const text = cp.hasAttribute('data-live') ? cp.parentElement.querySelector('input,textarea').value : CLIP[+cp.dataset.c];
    copy(text); return;
  }
  const ck = e.target.closest('.check');
  if (ck && ck.closest('.item')) {
    e.stopPropagation();
    const it = ck.closest('.item'); const id = it.dataset.id;
    done[id] = !done[id]; if (!done[id]) delete done[id];
    it.classList.toggle('done', !!done[id]); save(id, !!done[id]); progress(true); applyFilter(); return;
  }
  const tb = e.target.closest('[data-ld]');
  if (tb) {
    const root = tb.closest('.body');
    root.querySelectorAll('[data-ld]').forEach(b => b.classList.toggle('on', b === tb));
    root.querySelectorAll('[data-ldbox]').forEach(b => b.style.display = b.dataset.ldbox === tb.dataset.ld ? '' : 'none');
    return;
  }
  const hd = e.target.closest('.head');
  if (hd && !e.target.closest('input,textarea')) hd.parentElement.classList.toggle('open');
});

function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800); }
async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast('Copié ✓');
}

/* Filtres */
let filter = 'all';
$('filters').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  filter = c.dataset.f;
  document.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === c));
  applyFilter();
});
$('hideDone').addEventListener('change', applyFilter);
function applyFilter() {
  const hide = $('hideDone').checked;
  document.querySelectorAll('.item').forEach(it => {
    const t = it.dataset.type, p = it.dataset.prio;
    let show = filter === 'all' || (filter === 'urgent' && p === 'urgent' && t === 'fix') || (filter === 'fix' && t === 'fix' && p !== 'urgent') || (filter === t && (t === 'check' || t === 'seo'));
    if (hide && it.classList.contains('done')) show = false;
    it.classList.toggle('hide', !show);
  });
  const vis = { urgent: ['all', 'urgent'], fix: ['all', 'fix'], check: ['all', 'check'], seo: ['all', 'seo'], good: ['all'] };
  Object.keys(vis).forEach(k => $('sec-' + k).style.display = vis[k].includes(filter) ? '' : 'none');
}

/* Progression */
let prevPct = -1;
function progress(fromClick) {
  const all = document.querySelectorAll('.item');
  const n = all.length, d = document.querySelectorAll('.item.done').length;
  const pct = n ? Math.round(d / n * 100) : 0;
  $('pct').textContent = pct + '%';
  $('cnt').textContent = d + ' / ' + n + ' fait' + (d > 1 ? 's' : '');
  $('arc').style.strokeDashoffset = 553 - 553 * pct / 100;
  const urg = document.querySelectorAll('.item[data-prio=urgent][data-type=fix]');
  const urgLeft = [...urg].filter(i => !i.classList.contains('done')).length;
  $('msg').textContent = pct === 100 ? '🎉 Site au top, bravo !' : urgLeft ? '🚨 Encore ' + urgLeft + ' urgent' + (urgLeft > 1 ? 's' : '') + ' à régler' : pct >= 50 ? '💪 Plus que quelques détails' : '👍 Les urgences sont réglées';
  const cnt = sel => document.querySelectorAll(sel).length;
  $('stats').innerHTML =
    '<div class="stat r"><b>' + cnt('.item[data-type=fix][data-prio=urgent]') + '</b><span>urgents</span></div>' +
    '<div class="stat a"><b>' + cnt('.item[data-type=fix]:not([data-prio=urgent])') + '</b><span>correctifs</span></div>' +
    '<div class="stat c"><b>' + cnt('.item[data-type=check]') + '</b><span>à vérifier</span></div>' +
    '<div class="stat g"><b>' + cnt('.item[data-type=seo]') + '</b><span>optimisations SEO</span></div>';
  if (fromClick && pct === 100 && prevPct !== 100) confetti();
  prevPct = pct;
}
function confetti() {
  const cols = ['#00bcd4', '#7b61ff', '#ff5a5f', '#ffb020', '#22c55e'];
  for (let i = 0; i < 90; i++) {
    const c = document.createElement('div'); c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw'; c.style.background = cols[i % cols.length];
    c.style.animationDelay = Math.random() * .8 + 's'; c.style.animationDuration = 2 + Math.random() * 1.5 + 's';
    document.body.appendChild(c); setTimeout(() => c.remove(), 4200);
  }
}

document.querySelectorAll('#list-urgent .item:not(.done)').forEach(i => i.classList.add('open'));
progress(false); applyFilter();
`;
