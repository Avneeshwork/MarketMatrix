/* InsideMarket lessons admin. Vanilla JS, no libraries; runs under a strict CSP. */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = LB.esc;
const view = $('#view'), toastEl = $('#toast'), dlg = $('#dlg');
const S = {csrf: null, meta: null, lessons: [], lesson: null, dirty: false, preview: true, filter: {q: '', topic: '', status: ''}};

/* ---------- icons ---------- */
const P = {
  heading: '<path d="M6 4v16M18 4v16M6 12h12"/>', text: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  callout: '<path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/><path d="M9 18h6M10 21h4"/>',
  quote: '<path d="M7 7h4v4c0 3-2 5-4 6M14 7h4v4c0 3-2 5-4 6"/>', table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
  formula: '<path d="M5 19 9 5h2M7 12h5M14 9l6 8M20 9l-6 8"/>', file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  divider: '<path d="M3 12h18"/>', quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17h.01"/>',
  up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', import: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'
};
const ic = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
const TYPES = [
  ['heading', 'Heading'], ['text', 'Text'], ['image', 'Image'], ['video', 'Video'], ['list', 'List'], ['callout', 'Callout box'],
  ['quote', 'Quote'], ['table', 'Table'], ['formula', 'Formula'], ['file', 'PDF download'], ['quiz', 'Quick quiz'], ['divider', 'Divider']
];
const TYPE_NAME = Object.fromEntries(TYPES);

/* ---------- helpers ---------- */
function toast(msg, bad) {
  toastEl.textContent = msg; toastEl.className = 'toast' + (bad ? ' bad' : ''); toastEl.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { toastEl.hidden = true; }, bad ? 6000 : 2600);
}
async function api(method, path, body, headers) {
  const opt = {method, headers: Object.assign({}, headers || {}), credentials: 'same-origin'};
  if (S.csrf) opt.headers['X-CSRF'] = S.csrf;
  if (body instanceof Blob || body instanceof ArrayBuffer) opt.body = body;
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(path, opt);
  let data = null; try { data = await r.json(); } catch (e) { /* not json */ }
  if (r.status === 401 && path !== '/api/login') { S.csrf = null; login(); throw new Error('Please sign in again.'); }
  if (!r.ok) throw new Error((data && data.error) || `Request failed (${r.status})`);
  return data;
}
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const fmtDate = s => s ? new Date(s).toLocaleString('en-IN', {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'}) + ' IST' : '—';
const h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

/* Same allowlist as the server, so the preview matches what will be saved. */
const INLINE = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'CODE', 'A', 'BR', 'SUB', 'SUP']);
function cleanInline(html) {
  const t = document.createElement('template'); t.innerHTML = html || '';
  const walk = node => {
    let out = '';
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { out += esc(n.textContent).replace(/&quot;/g, '"').replace(/&#39;/g, "'"); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE'].includes(tag)) return;
      if (tag === 'DIV' || tag === 'P') { out += (out ? '<br>' : '') + walk(n); return; }
      if (!INLINE.has(tag)) { out += walk(n); return; }
      const t2 = tag === 'STRONG' ? 'b' : tag === 'EM' ? 'i' : tag.toLowerCase();
      if (t2 === 'br') { out += '<br>'; return; }
      if (t2 === 'a') {
        const href = (n.getAttribute('href') || '').trim();
        if (/^(https?:\/\/|mailto:)[^\s"'<>]+$/i.test(href) || /^#learn\/[a-z0-9-]+$/.test(href)) out += `<a href="${esc(href)}">${walk(n)}</a>`;
        else out += walk(n);
        return;
      }
      const inner = walk(n); if (inner) out += `<${t2}>${inner}</${t2}>`;
    });
    return out;
  };
  return walk(t.content).replace(/^(<br>)+|(<br>)+$/g, '').trim();
}

/* ---------- auth ---------- */
async function boot() {
  try {
    const me = await (await fetch('/api/me', {credentials: 'same-origin'})).json();
    if (!me.signed_in) return login(me.has_password);
    S.csrf = me.csrf; $('#who').hidden = false;
    S.meta = await api('GET', '/api/meta');
    route();
  } catch (e) { view.innerHTML = `<p class="empty">The admin server isn't answering. Is <code>./admin.sh</code> running?</p>`; }
}
function login(hasPassword) {
  $('#who').hidden = true;
  view.innerHTML = `<form class="card login" id="lf"><h1>Sign in</h1>
    ${hasPassword === false ? '<p class="warn">No password is set yet. In Terminal, run <code>.venv/bin/python admin/admin.py --set-password</code>, then restart the admin.</p>' : ''}
    <div class="field"><label for="pw">Admin password</label><input id="pw" type="password" autocomplete="current-password" required></div>
    <div class="err" id="lerr"></div><button class="btn pri" type="submit">Sign in</button></form>`;
  $('#pw').focus();
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    try { const r = await api('POST', '/api/login', {password: $('#pw').value}); S.csrf = r.csrf; boot(); }
    catch (err) { $('#lerr').textContent = err.message; $('#pw').select(); }
  };
}
$('#logout').onclick = async () => { if (S.dirty && !confirm('You have unsaved changes. Sign out anyway?')) return; await api('POST', '/api/logout').catch(() => {}); S.csrf = null; S.dirty = false; login(true); };
$('#home').onclick = e => { e.preventDefault(); location.hash = '#/'; };

/* ---------- routing ---------- */
let lastHash = location.hash;
window.addEventListener('hashchange', () => {
  if (S.dirty && !confirm('You have unsaved changes. Leave without saving?')) { history.replaceState(null, '', lastHash); return; }
  S.dirty = false; route();
});
window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
function route() {
  lastHash = location.hash; if (!S.csrf) return;
  const m = location.hash.match(/^#\/edit\/([a-z0-9]{12})$/);
  if (m) return editor(m[1]);
  if (location.hash === '#/new') return editor(null);
  list();
}

/* ---------- lessons list ---------- */
async function list() {
  view.innerHTML = '<p class="empty"><span class="busy"></span></p>';
  try { S.lessons = (await api('GET', '/api/lessons')).lessons; } catch (e) { view.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  const topics = S.meta.topics, levels = S.meta.levels;
  view.innerHTML = `<div class="head"><h1>Lessons</h1><span class="grow"></span>
      <button class="btn" id="imp">${ic('import')}Import a document</button><a class="btn pri" href="#/new">${ic('plus')}New lesson</a></div>
    <div class="filters"><input type="text" id="fq" placeholder="Search titles" value="${esc(S.filter.q)}" aria-label="Search titles">
      <select id="ft" aria-label="Topic"><option value="">All topics</option>${Object.entries(topics).map(([k, v]) => `<option value="${k}"${S.filter.topic === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <select id="fs" aria-label="Status"><option value="">Drafts and published</option><option value="draft"${S.filter.status === 'draft' ? ' selected' : ''}>Drafts</option><option value="published"${S.filter.status === 'published' ? ' selected' : ''}>Published</option></select></div>
    <div id="tbl"></div>`;
  const draw = () => {
    const q = S.filter.q.toLowerCase();
    const rows = S.lessons.filter(l => (!q || l.title.toLowerCase().includes(q)) && (!S.filter.topic || l.topic === S.filter.topic) && (!S.filter.status || l.status === S.filter.status));
    $('#tbl').innerHTML = !S.lessons.length ? `<div class="card empty">No lessons yet. Start a new lesson, or import a Google Doc, PDF or Word file.</div>`
      : !rows.length ? '<div class="card empty">No lessons match.</div>'
      : `<table class="lessons"><thead><tr><th>Title</th><th class="hide-sm">Topic</th><th class="hide-sm">Level</th><th>Status</th><th class="hide-sm">Blocks</th><th class="hide-sm">Updated</th></tr></thead><tbody>${rows.map(l => `
        <tr data-id="${esc(l.id)}" tabindex="0"><td><b>${esc(l.title)}</b>${l.start_here ? ' <span class="pill">Start here</span>' : ''}${l.featured ? ' <span class="pill">Featured</span>' : ''}</td>
        <td class="hide-sm">${esc(topics[l.topic] || l.topic)}</td><td class="hide-sm">${esc(levels[l.level] || l.level)}</td>
        <td><span class="pill ${esc(l.status)}">${l.status === 'published' ? 'Published' : 'Draft'}</span></td><td class="hide-sm">${l.blocks}</td><td class="hide-sm">${fmtDate(l.updated_at)}</td></tr>`).join('')}</tbody></table>`;
    view.querySelectorAll('tr[data-id]').forEach(tr => { const go = () => { location.hash = '#/edit/' + tr.dataset.id; }; tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
  };
  $('#fq').oninput = e => { S.filter.q = e.target.value; draw(); };
  $('#ft').onchange = e => { S.filter.topic = e.target.value; draw(); };
  $('#fs').onchange = e => { S.filter.status = e.target.value; draw(); };
  $('#imp').onclick = () => importDialog(true);
  draw();
}

/* ---------- editor ---------- */
function blank() { return {id: null, title: '', slug: '', summary: '', topic: 'basics', level: 'beginner', tags: [], cover: null, featured: false, start_here: false, order: 0, status: 'draft', author: '', blocks: []}; }
function newBlock(type) {
  const b = {id: uid(), type};
  ({heading: () => Object.assign(b, {level: 2, text: ''}), text: () => Object.assign(b, {html: ''}), list: () => Object.assign(b, {style: 'bullet', items: ['']}),
    image: () => Object.assign(b, {src: '', alt: '', caption: '', wide: false}), video: () => Object.assign(b, {provider: 'youtube', video_id: '', caption: '', title: ''}),
    callout: () => Object.assign(b, {tone: 'tip', title: '', html: ''}), quote: () => Object.assign(b, {html: '', cite: ''}),
    table: () => Object.assign(b, {header: true, rows: [['', ''], ['', '']], caption: ''}), formula: () => Object.assign(b, {text: '', caption: ''}),
    file: () => Object.assign(b, {src: '', name: '', size: 0}), quiz: () => Object.assign(b, {question: '', options: ['', ''], answer: 0, explain: ''}), divider: () => b}[type])();
  return b;
}

async function editor(id) {
  if (id) {
    view.innerHTML = '<p class="empty"><span class="busy"></span></p>';
    try { S.lesson = await api('GET', '/api/lessons/' + id); } catch (e) { view.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  } else if (!S.pendingImport) S.lesson = blank();
  if (S.pendingImport) { S.lesson = S.pendingImport; S.pendingImport = null; S.dirty = true; }
  const L = S.lesson;
  view.innerHTML = `<div class="ed-top">
      <a class="btn sm" href="#/">← Lessons</a><span class="state" id="state"></span><span class="grow"></span>
      <button class="btn sm mtoggle" id="pvt">${ic('eye')}Preview</button>
      <button class="btn sm" id="imp2">${ic('import')}Import</button>
      <button class="btn sm" id="pvd">${ic('eye')}<span>Hide preview</span></button>
      ${L.id ? '<button class="btn sm danger" id="del">Delete</button>' : ''}
      <button class="btn" id="save">Save draft</button><button class="btn pri" id="pub"></button></div>
    <div class="ed" id="ed"><div class="editor">
      <details class="card meta" ${L.id ? '' : 'open'}><summary>Lesson details</summary>
        <div class="field"><label for="m-title">Title</label><input id="m-title" type="text" maxlength="160" value="${esc(L.title)}" placeholder="e.g. What is a stock?"></div>
        <div class="field"><label for="m-sum">Summary</label><textarea id="m-sum" maxlength="400" rows="2" placeholder="One or two sentences shown on lesson cards">${esc(L.summary)}</textarea></div>
        <div class="row"><div class="field"><label for="m-topic">Topic</label><select id="m-topic">${Object.entries(S.meta.topics).map(([k, v]) => `<option value="${k}"${L.topic === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
          <div class="field"><label for="m-level">Level</label><select id="m-level">${Object.entries(S.meta.levels).map(([k, v]) => `<option value="${k}"${L.level === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
          <div class="field"><label for="m-order">Order in topic</label><input id="m-order" type="number" step="1" value="${Number(L.order) || 0}"></div></div>
        <div class="row"><div class="field"><label for="m-slug">Web address</label><input id="m-slug" type="text" maxlength="80" value="${esc(L.slug)}" placeholder="made from the title"><div class="hint">#learn/<span id="slugv">${esc(L.slug || '…')}</span></div></div>
          <div class="field"><label for="m-tags">Tags</label><input id="m-tags" type="text" value="${esc((L.tags || []).join(', '))}" placeholder="options, nifty"><div class="hint">Lessons tagged <b>options</b>, <b>market</b> or <b>sectors</b> also show on those pages.</div></div></div>
        <div class="field"><label>Cover image</label><div class="cover" id="m-cover"></div></div>
        <div class="row"><label class="check"><input type="checkbox" id="m-feat"${L.featured ? ' checked' : ''}> Feature on Home</label>
          <label class="check"><input type="checkbox" id="m-start"${L.start_here ? ' checked' : ''}> "Start here" lesson</label></div>
      </details>
      <div class="blocks" id="blocks"></div>
      <div class="adder"><div class="menu" id="addmenu">${TYPES.map(([k, v]) => `<button type="button" data-t="${k}">${ic(k)}${v}</button>`).join('')}</div></div>
    </div><article class="card preview" id="pv"></article></div>`;

  const bind = (sel, key, fn) => { const el = $(sel); el.addEventListener('input', () => { L[key] = fn ? fn(el) : el.value; changed(key === 'title'); }); };
  bind('#m-title', 'title'); bind('#m-sum', 'summary'); bind('#m-topic', 'topic'); bind('#m-level', 'level');
  bind('#m-order', 'order', el => Number(el.value) || 0); bind('#m-tags', 'tags', el => el.value.split(',').map(s => s.trim()).filter(Boolean));
  bind('#m-slug', 'slug', el => el.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'));
  bind('#m-feat', 'featured', el => el.checked); bind('#m-start', 'start_here', el => el.checked);
  drawCover();
  $('#addmenu').onclick = e => { const b = e.target.closest('button[data-t]'); if (b) addBlock(b.dataset.t, L.blocks.length); };
  $('#save').onclick = () => save('draft');
  $('#pub').onclick = () => save(L.status === 'published' && !S.dirty ? 'draft' : 'published');
  $('#imp2').onclick = () => importDialog(false);
  $('#pvd').onclick = () => { S.preview = !S.preview; $('#ed').classList.toggle('nopreview', !S.preview); $('#pvd span').textContent = S.preview ? 'Hide preview' : 'Show preview'; };
  $('#pvt').onclick = () => { const on = $('#ed').classList.toggle('show-preview'); $('#pvt').lastChild.textContent = on ? 'Edit' : 'Preview'; };
  if (!S.preview) $('#pvd').click();
  if ($('#del')) $('#del').onclick = async () => {
    if (!confirm(`Delete "${L.title}"? This removes it from the site and can't be undone.`)) return;
    try { await api('DELETE', '/api/lessons/' + L.id); S.dirty = false; toast('Lesson deleted.'); location.hash = '#/'; } catch (e) { toast(e.message, true); }
  };
  drawBlocks(); state(); preview();
  if (!L.id && !L.title) $('#m-title').focus();
}

function state() {
  const L = S.lesson;
  $('#state').textContent = (L.status === 'published' ? 'Published' : 'Draft') + (S.dirty ? ' · unsaved changes' : L.updated_at ? ' · saved ' + fmtDate(L.updated_at) : '');
  $('#pub').textContent = L.status === 'published' ? (S.dirty ? 'Update live lesson' : 'Unpublish') : 'Publish';
  $('#save').textContent = L.status === 'published' ? 'Save as draft' : 'Save draft';
}
let pvT;
function changed(titleChanged) {
  S.dirty = true; state();
  if (titleChanged && !S.lesson.id && !$('#m-slug').value) $('#slugv').textContent = slug(S.lesson.title) || '…';
  if ($('#m-slug')) $('#slugv').textContent = $('#m-slug').value || slug(S.lesson.title) || '…';
  clearTimeout(pvT); pvT = setTimeout(preview, 180);
}
const slug = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

function preview() {
  const L = S.lesson, pv = $('#pv'); if (!pv) return;
  const blocks = L.blocks.map(b => sanitizeForPreview(b)).filter(Boolean);
  const mins = Math.max(1, Math.round(blocks.reduce((n, b) => n + JSON.stringify(b).replace(/<[^>]+>/g, ' ').split(/\s+/).length * 0.6, 0) / 200));
  pv.innerHTML = `<h1 class="pv-title">${esc(L.title || 'Untitled lesson')}</h1>
    <div class="pv-meta">${esc(S.meta.topics[L.topic] || '')} · ${esc(S.meta.levels[L.level] || '')} · about ${mins} min read</div>
    ${L.summary ? `<p class="pv-sum">${esc(L.summary)}</p>` : ''}
    <div class="lesson-body">${LB.render(blocks, {base: '/'}) || '<p class="hint">Add blocks on the left and they show here in the same order.</p>'}</div>`;
  LB.wire(pv);
}
function sanitizeForPreview(b) {
  const c = Object.assign({}, b);
  ['html', 'caption', 'explain'].forEach(k => { if (typeof c[k] === 'string') c[k] = cleanInline(c[k]); });
  if (c.items) c.items = c.items.map(cleanInline).filter(Boolean);
  if (c.rows) c.rows = c.rows.map(r => r.map(cleanInline));
  if (c.type === 'image' || c.type === 'file' || (c.type === 'video' && c.provider === 'file')) { if (!c.src) return null; }
  if (c.type === 'video' && c.provider !== 'file' && !c.video_id) return null;
  if (c.type === 'quiz' && c.options) c.options = c.options.filter(o => o.trim());
  return c;
}

async function save(status) {
  const L = S.lesson, btns = [$('#save'), $('#pub')];
  if (!L.title.trim()) { toast('Give the lesson a title first.', true); $('details.meta').open = true; $('#m-title').focus(); return; }
  btns.forEach(b => { b.disabled = true; });
  try {
    const body = Object.assign({}, L, {status, blocks: L.blocks.map(b => sanitizeForPreview(b)).filter(Boolean)});
    const saved = await api('POST', '/api/lessons', body);
    const isNew = !L.id;
    S.lesson = saved; S.dirty = false;
    toast(status === 'published' ? 'Published. It shows on the site within 2 minutes.' : L.status === 'published' ? 'Unpublished. It is a draft again.' : 'Draft saved.');
    if (isNew) { lastHash = '#/edit/' + saved.id; history.replaceState(null, '', lastHash); editor(saved.id); }
    else { $('#m-slug').value = saved.slug; drawBlocks(); state(); preview(); }
  } catch (e) { toast(e.message, true); } finally { btns.forEach(b => { if (b.isConnected) b.disabled = false; }); }
}

/* ---------- blocks ---------- */
function addBlock(type, at) {
  const b = newBlock(type); S.lesson.blocks.splice(at, 0, b); drawBlocks(); changed();
  const el = document.querySelector(`.blk[data-id="${b.id}"]`);
  if (el) { el.scrollIntoView({block: 'center', behavior: 'smooth'}); const f = el.querySelector('input[type=text],.rt,textarea'); if (f) setTimeout(() => f.focus(), 200); }
}
function move(i, j) { const B = S.lesson.blocks; if (j < 0 || j >= B.length) return; const [b] = B.splice(i, 1); B.splice(j, 0, b); drawBlocks(); changed(); }

function drawBlocks() {
  const host = $('#blocks'), B = S.lesson.blocks; host.innerHTML = '';
  if (!B.length) host.appendChild(h('<p class="hint" style="text-align:center;margin:8px 0 0">Pick a block below to start. Blocks show on the lesson in this order.</p>'));
  B.forEach((b, i) => {
    host.appendChild(inserter(i));
    const el = h(`<section class="blk" data-id="${esc(b.id)}" aria-label="${esc(TYPE_NAME[b.type])} block ${i + 1}">
      <div class="blk-h"><span class="ico handle" draggable="true" title="Drag to move" aria-hidden="true">${ic('grip')}</span><span class="type">${ic(b.type)}${esc(TYPE_NAME[b.type])}</span><span class="grow"></span>
      <button class="ico" data-a="up" title="Move up" aria-label="Move up"${i === 0 ? ' disabled' : ''}>${ic('up')}</button>
      <button class="ico" data-a="down" title="Move down" aria-label="Move down"${i === B.length - 1 ? ' disabled' : ''}>${ic('down')}</button>
      <button class="ico" data-a="dup" title="Duplicate" aria-label="Duplicate">${ic('copy')}</button>
      <button class="ico" data-a="del" title="Remove" aria-label="Remove">${ic('trash')}</button></div><div class="blk-b"></div></section>`);
    el.querySelector('.blk-b').appendChild(form(b));
    el.querySelector('.blk-h').onclick = e => {
      const a = e.target.closest('button[data-a]'); if (!a) return;
      const idx = S.lesson.blocks.indexOf(b);
      if (a.dataset.a === 'up') move(idx, idx - 1);
      if (a.dataset.a === 'down') move(idx, idx + 1);
      if (a.dataset.a === 'dup') { const c = JSON.parse(JSON.stringify(b)); c.id = uid(); S.lesson.blocks.splice(idx + 1, 0, c); drawBlocks(); changed(); }
      if (a.dataset.a === 'del') { S.lesson.blocks.splice(idx, 1); drawBlocks(); changed(); toast('Block removed.'); }
    };
    dnd(el, b);
    host.appendChild(el);
  });
  if (B.length) host.appendChild(inserter(B.length));
}
function inserter(at) {
  const el = h(`<div class="ins"><button type="button" title="Add a block here" aria-label="Add a block here">${ic('plus')}</button></div>`);
  el.querySelector('button').onclick = () => {
    if (el.nextElementSibling && el.nextElementSibling.classList.contains('menu')) { el.nextElementSibling.remove(); return; }
    document.querySelectorAll('#blocks > .menu').forEach(m => m.remove());
    const m = h(`<div class="menu" style="margin:4px 0 8px">${TYPES.map(([k, v]) => `<button type="button" data-t="${k}">${ic(k)}${v}</button>`).join('')}</div>`);
    m.onclick = e => { const b = e.target.closest('button[data-t]'); if (b) addBlock(b.dataset.t, at); };
    el.after(m);
  };
  return el;
}
let dragId = null;
function dnd(el, b) {
  const handle = el.querySelector('.handle');
  handle.addEventListener('dragstart', e => { dragId = b.id; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id); e.dataTransfer.setDragImage(el, 20, 20); });
  handle.addEventListener('dragend', () => { dragId = null; el.classList.remove('drag'); document.querySelectorAll('.over-top,.over-bottom').forEach(x => x.classList.remove('over-top', 'over-bottom')); });
  el.addEventListener('dragover', e => {
    if (!dragId || dragId === b.id) return; e.preventDefault();
    const r = el.getBoundingClientRect(), top = e.clientY < r.top + r.height / 2;
    el.classList.toggle('over-top', top); el.classList.toggle('over-bottom', !top);
  });
  el.addEventListener('dragleave', () => el.classList.remove('over-top', 'over-bottom'));
  el.addEventListener('drop', e => {
    if (!dragId || dragId === b.id) return; e.preventDefault();
    const B = S.lesson.blocks, from = B.findIndex(x => x.id === dragId), r = el.getBoundingClientRect();
    let to = B.indexOf(b) + (e.clientY < r.top + r.height / 2 ? 0 : 1);
    if (from < to) to--;
    const [m] = B.splice(from, 1); B.splice(to, 0, m); dragId = null; drawBlocks(); changed();
  });
}

/* ---------- block forms ---------- */
function input(label, value, onInput, attrs) {
  const id = 'f' + uid();
  const el = h(`<div class="field"><label for="${id}">${esc(label)}</label><input id="${id}" type="text" value="${esc(value || '')}" ${attrs || ''}></div>`);
  el.querySelector('input').oninput = e => { onInput(e.target.value); changed(); };
  return el;
}
function select(label, value, options, onChange) {
  const id = 'f' + uid();
  const el = h(`<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}">${options.map(([k, v]) => `<option value="${k}"${value === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>`);
  el.querySelector('select').onchange = e => { onChange(e.target.value); changed(); };
  return el;
}
function rich(label, value, onInput, opts) {
  const o = opts || {};
  const el = h(`<div class="field">${label ? `<label>${esc(label)}</label>` : ''}<div class="tools" role="toolbar" aria-label="Formatting">
      <button type="button" data-c="bold" title="Bold (Ctrl+B)"><b>B</b></button><button type="button" data-c="italic" title="Italic (Ctrl+I)"><i>I</i></button>
      <button type="button" data-c="underline" title="Underline"><u>U</u></button><button type="button" data-c="code" title="Code" style="font-family:monospace">&lt;/&gt;</button>
      <button type="button" data-c="link" title="Link">🔗</button><button type="button" data-c="clear" title="Clear formatting">⌫</button></div>
    <div class="rt${o.small ? ' sm' : ''}" contenteditable="true" role="textbox" aria-multiline="true" data-ph="${esc(o.ph || 'Write here…')}"></div></div>`);
  const rt = el.querySelector('.rt'); rt.innerHTML = cleanInline(value || '');
  const sync = () => { onInput(rt.innerHTML); changed(); };
  rt.addEventListener('input', sync);
  rt.addEventListener('blur', () => { const c = cleanInline(rt.innerHTML); if (c !== rt.innerHTML) rt.innerHTML = c; onInput(c); });
  rt.addEventListener('paste', e => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain');
    document.execCommand('insertHTML', false, html ? cleanInline(html) : esc(text).replace(/\n/g, '<br>'));
  });
  el.querySelector('.tools').onmousedown = e => e.preventDefault();
  el.querySelector('.tools').onclick = e => {
    const b = e.target.closest('button[data-c]'); if (!b) return; rt.focus();
    const c = b.dataset.c;
    if (c === 'link') {
      const url = prompt('Link address (https://…, or #learn/lesson-name for another lesson)', 'https://');
      if (url && (/^(https?:\/\/|mailto:)\S+$/i.test(url) || /^#learn\/[a-z0-9-]+$/.test(url))) document.execCommand('createLink', false, url);
      else if (url) toast('Links must start with https:// or #learn/.', true);
    } else if (c === 'code') {
      const sel = window.getSelection(); if (sel.rangeCount && !sel.isCollapsed) document.execCommand('insertHTML', false, `<code>${esc(sel.toString())}</code>`);
    } else if (c === 'clear') document.execCommand('removeFormat');
    else document.execCommand(c);
    sync();
  };
  return el;
}
function mediaPicker(b, kind, accept, onDone) {
  const el = h(`<div class="field"><div class="media-pick"></div></div>`), box = el.firstChild;
  const draw = () => {
    box.innerHTML = '';
    if (b.src) {
      box.appendChild(kind === 'image' ? h(`<img src="/${esc(b.src)}" alt="">`) : kind === 'video' ? h(`<video src="/${esc(b.src)}" controls preload="metadata"></video>`) : h(`<span>📄 ${esc(b.name || 'file')}</span>`));
    }
    const drop = h(`<label class="drop" style="flex:1;min-width:200px"><input type="file" accept="${accept}" hidden><span>${b.src ? 'Replace' : 'Choose'} a file or drop it here</span></label>`);
    const inp = drop.querySelector('input');
    const go = async file => {
      if (!file) return;
      drop.querySelector('span').innerHTML = '<span class="busy"></span> Uploading…';
      try { const r = await api('POST', '/api/media', file); onDone(r, file); draw(); changed(); toast('Uploaded.'); }
      catch (e) { toast(e.message, true); draw(); }
    };
    inp.onchange = () => go(inp.files[0]);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
    drop.ondragleave = () => drop.classList.remove('on');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); go(e.dataTransfer.files[0]); };
    box.appendChild(drop);
  };
  draw();
  return el;
}

function form(b) {
  const f = document.createElement('div');
  const add = x => f.appendChild(x);
  switch (b.type) {
    case 'heading': {
      const r = h('<div class="row"></div>');
      r.appendChild(input('Heading', b.text, v => { b.text = v; }, 'maxlength="200"'));
      const s = select('Size', String(b.level), [['2', 'Section'], ['3', 'Sub-section']], v => { b.level = Number(v); }); s.style.maxWidth = '160px'; r.appendChild(s);
      add(r); break;
    }
    case 'text': add(rich('', b.html, v => { b.html = v; })); break;
    case 'list': {
      add(select('Style', b.style, [['bullet', 'Bullets'], ['number', 'Numbered']], v => { b.style = v; }));
      const items = h('<div></div>');
      const draw = () => {
        items.innerHTML = '';
        b.items.forEach((it, i) => {
          const row = h(`<div class="li-row"><span style="padding-top:9px;color:var(--mute);min-width:18px">${b.style === 'number' ? i + 1 + '.' : '•'}</span></div>`);
          const r = rich('', it, v => { b.items[i] = v; }, {small: true, ph: 'List item'}); r.style.flex = '1'; r.style.marginBottom = '0';
          row.appendChild(r);
          const del = h(`<button class="ico" type="button" title="Remove item" aria-label="Remove item">${ic('trash')}</button>`);
          del.onclick = () => { b.items.splice(i, 1); if (!b.items.length) b.items.push(''); draw(); changed(); };
          row.appendChild(del); items.appendChild(row);
        });
        const more = h('<button class="btn sm" type="button">+ Add item</button>');
        more.onclick = () => { b.items.push(''); draw(); changed(); const r = items.querySelectorAll('.rt'); r[r.length - 1].focus(); };
        items.appendChild(more);
      };
      draw(); add(items); break;
    }
    case 'image':
      add(mediaPicker(b, 'image', 'image/png,image/jpeg,image/gif,image/webp', r => { b.src = r.src; }));
      add(input('Alt text (what the image shows, for screen readers)', b.alt, v => { b.alt = v; }, 'maxlength="300"'));
      add(rich('Caption', b.caption, v => { b.caption = v; }, {small: true, ph: 'Optional caption'}));
      { const c = h(`<label class="check"><input type="checkbox"${b.wide ? ' checked' : ''}> Full width</label>`); c.querySelector('input').onchange = e => { b.wide = e.target.checked; changed(); }; add(c); }
      break;
    case 'video': {
      const body = h('<div></div>');
      const draw = () => {
        body.innerHTML = '';
        if (b.provider === 'file') body.appendChild(mediaPicker(b, 'video', 'video/mp4,video/webm', r => { b.src = r.src; }));
        else {
          const el = input('YouTube or Vimeo link', b.video_id ? (b.provider === 'vimeo' ? 'https://vimeo.com/' + b.video_id : 'https://youtu.be/' + b.video_id) : '', v => {
            const yt = v.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/), vm = v.match(/vimeo\.com\/(?:video\/)?(\d{6,12})/);
            if (yt) { b.provider = 'youtube'; b.video_id = yt[1]; } else if (vm) { b.provider = 'vimeo'; b.video_id = vm[1]; } else b.video_id = '';
            hint.textContent = v && !b.video_id ? 'That link isn’t a YouTube or Vimeo video.' : '';
          }, 'placeholder="https://www.youtube.com/watch?v=…"');
          const hint = h('<div class="hint"></div>'); el.appendChild(hint); body.appendChild(el);
        }
      };
      add(select('Source', b.provider === 'file' ? 'file' : 'link', [['link', 'YouTube or Vimeo link'], ['file', 'Upload a video file']], v => {
        if (v === 'file') { b.provider = 'file'; delete b.video_id; } else { b.provider = 'youtube'; b.video_id = ''; delete b.src; } draw();
      }));
      draw(); add(body);
      add(input('Title (for screen readers)', b.title, v => { b.title = v; }));
      add(rich('Caption', b.caption, v => { b.caption = v; }, {small: true, ph: 'Optional caption'}));
      break;
    }
    case 'callout': {
      const r = h('<div class="row"></div>');
      r.appendChild(select('Kind', b.tone, [['tip', 'Tip'], ['note', 'Note'], ['warning', 'Careful'], ['key', 'Key point']], v => { b.tone = v; }));
      r.appendChild(input('Title', b.title, v => { b.title = v; }, 'placeholder="Uses the kind if empty" maxlength="120"'));
      add(r); add(rich('', b.html, v => { b.html = v; })); break;
    }
    case 'quote': add(rich('', b.html, v => { b.html = v; }, {ph: 'The quote'})); add(input('Who said it', b.cite, v => { b.cite = v; })); break;
    case 'formula':
      { const id = 'f' + uid(); const el = h(`<div class="field"><label for="${id}">Formula</label><textarea id="${id}" rows="2" style="font-family:ui-monospace,Menlo,monospace" placeholder="P/E ratio = Share price ÷ Earnings per share"></textarea></div>`);
        el.querySelector('textarea').value = b.text || ''; el.querySelector('textarea').oninput = e => { b.text = e.target.value; changed(); }; add(el); }
      add(rich('Explanation', b.caption, v => { b.caption = v; }, {small: true, ph: 'Optional: what each part means'}));
      break;
    case 'table': {
      const grid = h('<div class="grid-ed"></div>');
      const draw = () => {
        const cols = Math.max(1, ...b.rows.map(r => r.length));
        grid.innerHTML = `<table>${b.rows.map((r, i) => `<tr>${Array.from({length: cols}, (_, j) => `<td><input type="text" data-r="${i}" data-c="${j}" value="${esc(r[j] || '')}" aria-label="Row ${i + 1} column ${j + 1}"${i === 0 && b.header ? ' style="font-weight:600"' : ''}></td>`).join('')}</tr>`).join('')}</table>
          <div class="row" style="margin-top:6px;flex-wrap:wrap;gap:6px"><button class="btn sm" data-t="r+">+ Row</button><button class="btn sm" data-t="c+">+ Column</button><button class="btn sm" data-t="r-">− Row</button><button class="btn sm" data-t="c-">− Column</button></div>`;
        grid.querySelectorAll('input').forEach(inp => { inp.oninput = () => { b.rows[inp.dataset.r][inp.dataset.c] = esc(inp.value); changed(); }; inp.value = (b.rows[inp.dataset.r][inp.dataset.c] || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'); });
        grid.querySelectorAll('button[data-t]').forEach(btn => { btn.style.flex = '0'; btn.onclick = () => {
          const t = btn.dataset.t;
          if (t === 'r+') b.rows.push(Array(cols).fill(''));
          if (t === 'c+') b.rows.forEach(r => { while (r.length < cols) r.push(''); r.push(''); });
          if (t === 'r-' && b.rows.length > 1) b.rows.pop();
          if (t === 'c-' && cols > 1) b.rows.forEach(r => r.splice(cols - 1, 1));
          draw(); changed();
        }; });
      };
      draw(); add(grid);
      { const c = h(`<label class="check" style="margin-top:8px"><input type="checkbox"${b.header ? ' checked' : ''}> First row is a header</label>`); c.querySelector('input').onchange = e => { b.header = e.target.checked; draw(); changed(); }; add(c); }
      add(rich('Caption', b.caption, v => { b.caption = v; }, {small: true, ph: 'Optional caption'}));
      break;
    }
    case 'file':
      add(mediaPicker(b, 'file', 'application/pdf', (r, file) => { b.src = r.src; b.size = r.size; if (!b.name) b.name = file.name; nameIn.querySelector('input').value = b.name; }));
      var nameIn = input('Name shown on the download', b.name, v => { b.name = v; }); add(nameIn);
      break;
    case 'quiz': {
      add(input('Question', b.question, v => { b.question = v; }));
      const opts = h('<div class="field"><label>Answers (pick the right one)</label><div></div></div>'), list = opts.lastChild;
      const draw = () => {
        list.innerHTML = '';
        const name = 'q' + b.id;
        b.options.forEach((o, i) => {
          const row = h(`<div class="opt-row"><input type="radio" name="${name}" aria-label="Correct answer"${b.answer === i ? ' checked' : ''}><input type="text" value="${esc(o)}" placeholder="Answer ${i + 1}" aria-label="Answer ${i + 1}"><button class="ico" type="button" aria-label="Remove answer">${ic('trash')}</button></div>`);
          row.children[0].onchange = () => { b.answer = i; changed(); };
          row.children[1].oninput = e => { b.options[i] = e.target.value; changed(); };
          row.children[2].onclick = () => { if (b.options.length <= 2) return toast('A quiz needs at least two answers.', true); b.options.splice(i, 1); if (b.answer >= b.options.length) b.answer = 0; draw(); changed(); };
          list.appendChild(row);
        });
        if (b.options.length < 6) { const m = h('<button class="btn sm" type="button">+ Add answer</button>'); m.onclick = () => { b.options.push(''); draw(); changed(); }; list.appendChild(m); }
      };
      draw(); add(opts);
      add(rich('Explanation shown after answering', b.explain, v => { b.explain = v; }, {small: true}));
      break;
    }
    case 'divider': add(h('<p class="hint" style="margin:0">A line that separates sections.</p>')); break;
  }
  return f;
}

function drawCover() {
  const L = S.lesson, host = $('#m-cover');
  host.innerHTML = (L.cover ? `<img src="/${esc(L.cover)}" alt="">` : '') + `<label class="btn sm"><input type="file" accept="image/png,image/jpeg,image/webp" hidden>${L.cover ? 'Replace' : 'Upload'}</label>` + (L.cover ? '<button class="btn sm" type="button" id="rmcover">Remove</button>' : '') + '<span class="hint">Shown on lesson cards. 16:9 works best.</span>';
  host.querySelector('input').onchange = async e => {
    try { const r = await api('POST', '/api/media', e.target.files[0]); L.cover = r.src; drawCover(); changed(); } catch (err) { toast(err.message, true); }
  };
  if ($('#rmcover')) $('#rmcover').onclick = () => { L.cover = null; drawCover(); changed(); };
}

/* ---------- import ---------- */
function importDialog(asNew) {
  const hasBlocks = !asNew && S.lesson && S.lesson.blocks.length;
  dlg.innerHTML = `<form class="dlg" method="dialog" id="impf"><h2>Import a document</h2>
    <div class="tabs" role="tablist"><button type="button" class="on" data-tab="file" role="tab">Upload a file</button><button type="button" data-tab="gdoc" role="tab">Google Docs link</button></div>
    <div data-pane="file"><label class="drop" id="idrop"><input type="file" hidden accept=".pdf,.docx,.md,.markdown,.txt,.html,.htm,.zip,application/pdf"><span>Choose a file or drop it here<br><small>PDF, Word (.docx), Markdown, text, HTML, or a Google Docs “Web page (.zip)” download</small></span></label>
      <label class="check" style="margin-top:10px"><input type="checkbox" id="iatt"> For a PDF, also add the original as a download at the end</label></div>
    <div data-pane="gdoc" hidden><div class="field"><label for="iurl">Google Docs link</label><input id="iurl" type="url" placeholder="https://docs.google.com/document/d/…"></div>
      <p class="hint">Set the doc to “Anyone with the link can view” first. For a private doc, use File › Download › Web page (.html, zipped) and upload the .zip instead.</p></div>
    ${hasBlocks ? `<div class="field" style="margin-top:12px"><label>This lesson already has ${S.lesson.blocks.length} blocks</label>
      <label class="check"><input type="radio" name="imode" value="append" checked> Add the imported blocks at the end</label>
      <label class="check"><input type="radio" name="imode" value="replace"> Replace all blocks</label></div>` : ''}
    <div id="iwarn"></div>
    <div class="dlg-foot"><button class="btn" type="button" id="icancel">Cancel</button><button class="btn pri" type="button" id="igo" disabled>Import</button></div></form>`;
  dlg.showModal();
  let tab = 'file', file = null;
  const go = $('#igo', dlg), drop = $('#idrop', dlg), finp = drop.querySelector('input');
  const ready = () => { go.disabled = tab === 'file' ? !file : !/docs\.google\.com\/document\//.test($('#iurl', dlg).value); };
  dlg.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => {
    tab = t.dataset.tab; dlg.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === t));
    dlg.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tab; }); ready();
    if (tab === 'gdoc') $('#iurl', dlg).focus();
  });
  const pick = f => { file = f; if (f) drop.querySelector('span').innerHTML = `<b>${esc(f.name)}</b><br><small>${Math.max(1, Math.round(f.size / 1024))} KB · click to choose another</small>`; ready(); };
  finp.onchange = () => pick(finp.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
  drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); pick(e.dataTransfer.files[0]); };
  $('#iurl', dlg).oninput = ready;
  $('#icancel', dlg).onclick = () => dlg.close();
  go.onclick = async () => {
    go.disabled = true; go.innerHTML = '<span class="busy"></span> Importing…';
    try {
      const r = tab === 'file'
        ? await api('POST', '/api/import/file', file, {'X-Filename': file.name.replace(/[^\x20-\x7e]/g, '_'), 'X-Attach-Original': $('#iatt', dlg).checked ? '1' : '0'})
        : await api('POST', '/api/import/gdoc', {url: $('#iurl', dlg).value.trim()});
      if (!r.count) throw new Error('Nothing could be read from that document.' + (r.warnings.length ? ' ' + r.warnings.join(' ') : ''));
      const mode = (dlg.querySelector('input[name=imode]:checked') || {}).value || 'append';
      if (asNew || !S.lesson) {
        S.pendingImport = Object.assign(blank(), {title: r.title || '', blocks: r.blocks, source: r.source});
        dlg.close(); if (location.hash === '#/new') route(); else location.hash = '#/new';
      } else {
        S.lesson.blocks = mode === 'replace' ? r.blocks : S.lesson.blocks.concat(r.blocks);
        if (!S.lesson.title && r.title) { S.lesson.title = r.title; $('#m-title').value = r.title; }
        S.lesson.source = r.source; dlg.close(); drawBlocks(); changed(true);
      }
      toast(`Imported ${r.count} blocks. Check them, then save.` + (r.warnings.length ? ' ' + r.warnings.join(' ') : ''), r.warnings.length > 0);
    } catch (e) {
      $('#iwarn', dlg).innerHTML = `<div class="warn">${esc(e.message)}</div>`; go.disabled = false; go.textContent = 'Import';
    }
  };
}

document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's' && $('#save')) { e.preventDefault(); save(S.lesson.status === 'published' ? 'published' : 'draft'); }
});
boot();
})();
