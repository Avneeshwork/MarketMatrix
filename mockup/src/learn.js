/* Learn: the lessons catalogue (#learn), one lesson (#learn/<slug>), the Home
   "Learn" card and "Learn about this" links on other pages. Lessons are written
   in the admin panel and read from /v1/learn/*.json; LB (blocks.js) renders them. */
const LEARN = (() => {
  const esc = LB.esc;
  const TOPIC_ICON = {
    basics: '<path d="M4 19V5M4 19h16M8 15l3-4 3 2 5-6"/>', stocks: '<rect x="4" y="9" width="4" height="10"/><rect x="10" y="5" width="4" height="14"/><rect x="16" y="12" width="4" height="7"/>',
    charts: '<path d="M3 17l5-6 4 3 8-9"/><path d="M15 5h5v5"/>', fundamentals: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 12h6M9 16h6M9 8h3"/>',
    options: '<path d="M4 18c4 0 4-12 8-12s4 12 8 12"/>', funds: '<circle cx="12" cy="12" r="8"/><path d="M12 4v8l6 4"/>',
    macro: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', personal: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>'
  };
  const svg = (p, cls) => `<svg class="${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const S = {index: null, lessons: {}, filter: {q: '', topic: '', level: ''}};

  /* reading progress stays in this browser only */
  const store = {
    read() { try { return JSON.parse(localStorage.getItem('im-learn') || '{}'); } catch (e) { return {}; } },
    write(v) { try { localStorage.setItem('im-learn', JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  const progress = () => { const p = store.read(); p.done = p.done || {}; return p; };
  const markOpened = slug => { const p = progress(); p.last = {slug, at: Date.now()}; store.write(p); };
  const markDone = slug => { const p = progress(); if (!p.done[slug]) { p.done[slug] = Date.now(); store.write(p); } };

  async function getJSON(url) {
    const r = await fetch(url, {credentials: 'same-origin'});
    if (r.status === 429) throw new Error('Too many requests. Please wait a minute.');
    if (!r.ok) throw new Error(r.status === 404 ? 'not found' : 'Could not load lessons.');
    return r.json();
  }
  async function index() {
    if (S.index) return S.index;
    const boot = document.getElementById('mm-data');
    if (boot && !S.bootTried) { S.bootTried = true; try { const d = JSON.parse(boot.textContent); if (d.learn) return (S.index = d.learn); } catch (e) { /* fall through */ } }
    try { S.index = await getJSON('/v1/learn/index.json'); } catch (e) { S.index = {lessons: [], topics: [], levels: [], error: e.message}; }
    return S.index;
  }
  const topicName = (idx, k) => ((idx.topics || []).find(t => t.k === k) || {}).name || k;
  const levelName = (idx, k) => ((idx.levels || []).find(t => t.k === k) || {}).name || k;
  const dateText = s => s ? new Date(s).toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata'}) : '';

  function cardHTML(idx, l, opts) {
    const o = opts || {}, done = progress().done[l.slug];
    const art = l.cover ? `<img src="/learn/${esc(l.cover)}" alt="" loading="lazy" decoding="async">` : `<span class="lt-art t-${esc(l.topic)}">${svg(TOPIC_ICON[l.topic] || TOPIC_ICON.basics)}</span>`;
    return `<a class="lcard${o.compact ? ' compact' : ''}" href="#learn/${esc(l.slug)}">
      <span class="lcard-art">${art}</span>
      <span class="lcard-b"><span class="lcard-k">${esc(topicName(idx, l.topic))}</span>
        <b class="lcard-t">${esc(l.title)}</b>${!o.compact && l.summary ? `<span class="lcard-s">${esc(l.summary)}</span>` : ''}
        <span class="lcard-m"><span class="lvl ${esc(l.level)}">${esc(levelName(idx, l.level))}</span><span>${l.minutes} min</span>${done ? '<span class="done">✓ Read</span>' : ''}</span></span></a>`;
  }

  /* ---------- #learn ---------- */
  async function viewIndex(app) {
    const idx = await index(), L = idx.lessons || [];
    const p = progress(), last = p.last && L.find(l => l.slug === p.last.slug && !p.done[l.slug]);
    const start = L.filter(l => l.start_here).sort((a, b) => a.order - b.order);
    const doneCount = L.filter(l => p.done[l.slug]).length;
    app.innerHTML = `
    <section class="learn-hero">
      <div><span class="eyebrow">Learn</span><h1>Understand the market, one short lesson at a time</h1>
        <p>Free lessons in plain words, from what a share is to reading option chains. No tips, no jargon you can't look up.</p></div>
      ${L.length ? `<div class="learn-stat"><b class="num">${L.length}</b> lessons<br><b class="num">${doneCount}</b> read on this device</div>` : ''}
    </section>
    ${last ? `<a class="continue card" href="#learn/${esc(last.slug)}"><span class="eyebrow">Continue where you left off</span><b>${esc(last.title)}</b><span class="lnote">${esc(topicName(idx, last.topic))} · ${last.minutes} min</span></a>` : ''}
    ${start.length ? `<section class="card learn-path"><div class="card-h"><div><h2>Start here</h2><div class="sub">New to markets? Read these in order.</div></div></div>
      <ol class="path">${start.map((l, i) => `<li class="${p.done[l.slug] ? 'is-done' : ''}"><a href="#learn/${esc(l.slug)}"><span class="step num">${p.done[l.slug] ? '✓' : i + 1}</span><span><b>${esc(l.title)}</b><small>${l.minutes} min · ${esc(levelName(idx, l.level))}</small></span></a></li>`).join('')}</ol></section>` : ''}
    <div class="learn-filters" role="search">
      <input type="search" id="lq" placeholder="Search lessons" aria-label="Search lessons" value="${esc(S.filter.q)}">
      <div class="chips" role="group" aria-label="Topic"><button class="chip" data-topic="" aria-pressed="${!S.filter.topic}">All topics</button>${(idx.topics || []).filter(t => L.some(l => l.topic === t.k)).map(t => `<button class="chip" data-topic="${esc(t.k)}" aria-pressed="${S.filter.topic === t.k}">${esc(t.name)}</button>`).join('')}</div>
      <select id="llvl" aria-label="Level"><option value="">All levels</option>${(idx.levels || []).map(v => `<option value="${esc(v.k)}"${S.filter.level === v.k ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
    </div>
    <div id="lgrid"></div>`;
    const draw = () => {
      const q = S.filter.q.trim().toLowerCase();
      const rows = L.filter(l => (!S.filter.topic || l.topic === S.filter.topic) && (!S.filter.level || l.level === S.filter.level) &&
        (!q || (l.title + ' ' + l.summary + ' ' + (l.tags || []).join(' ')).toLowerCase().includes(q)));
      const host = document.getElementById('lgrid');
      if (!L.length) { host.innerHTML = `<div class="card empty-learn">${idx.error ? esc(idx.error) : 'Lessons are on their way. Check back soon.'}</div>`; return; }
      if (!rows.length) { host.innerHTML = '<div class="card empty-learn">No lessons match. Try another word or topic.</div>'; return; }
      const groups = (idx.topics || []).map(t => [t, rows.filter(l => l.topic === t.k)]).filter(([, r]) => r.length);
      host.innerHTML = groups.map(([t, r]) => `<section class="ltopic"><h2>${svg(TOPIC_ICON[t.k] || '', 'ti')}${esc(t.name)} <span class="lnote">${r.length}</span></h2><div class="lgrid">${r.map(l => cardHTML(idx, l)).join('')}</div></section>`).join('');
    };
    draw();
    document.getElementById('lq').addEventListener('input', e => { S.filter.q = e.target.value; draw(); });
    document.getElementById('llvl').addEventListener('change', e => { S.filter.level = e.target.value; draw(); });
    app.querySelectorAll('[data-topic]').forEach(b => b.addEventListener('click', () => {
      S.filter.topic = b.dataset.topic; app.querySelectorAll('[data-topic]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw();
    }));
    document.title = 'Learn · InsideMarket';
  }

  /* ---------- #learn/<slug> ---------- */
  async function viewLesson(app, slug) {
    const idx = await index();
    let lesson = S.lessons[slug];
    if (!lesson) {
      try { lesson = S.lessons[slug] = await getJSON('/v1/learn/' + encodeURIComponent(slug) + '.json'); }
      catch (e) { app.innerHTML = `<div class="card empty-learn">${e.message === 'not found' ? 'That lesson isn’t available. It may have moved.' : esc(e.message)} <a href="#learn">All lessons →</a></div>`; return; }
    }
    const same = (idx.lessons || []).filter(l => l.topic === lesson.topic);
    const i = same.findIndex(l => l.slug === slug), prev = same[i - 1], next = same[i + 1];
    const more = same.filter(l => l.slug !== slug && l !== prev && l !== next).slice(0, 3);
    const toc = LB.toc(lesson.blocks);
    app.innerHTML = `<div class="readbar" aria-hidden="true"><i id="rb"></i></div>
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#learn">Learn</a> / <a href="#learn" data-go-topic="${esc(lesson.topic)}">${esc(topicName(idx, lesson.topic))}</a></nav>
    <div class="lesson${toc.length >= 3 ? ' has-toc' : ''}">
      <article>
        <header class="lesson-h"><h1>${esc(lesson.title)}</h1>
          <div class="lesson-meta"><span class="lvl ${esc(lesson.level)}">${esc(levelName(idx, lesson.level))}</span><span>${lesson.minutes} min read</span><span>Updated ${dateText(lesson.updated_at)}</span></div>
          ${lesson.summary ? `<p class="lesson-sum">${esc(lesson.summary)}</p>` : ''}</header>
        <div class="lesson-body" id="lbody">${LB.render(lesson.blocks, {base: '/learn/'})}</div>
        <div id="lend" class="lesson-end"><p class="lnote">Educational content only, not investment advice.</p></div>
        <nav class="lesson-nav" aria-label="More lessons">${prev ? `<a class="card" href="#learn/${esc(prev.slug)}"><small>← Previous</small><b>${esc(prev.title)}</b></a>` : '<span></span>'}${next ? `<a class="card next" href="#learn/${esc(next.slug)}"><small>Next →</small><b>${esc(next.title)}</b></a>` : ''}</nav>
        ${more.length ? `<section class="ltopic"><h2>More in ${esc(topicName(idx, lesson.topic))}</h2><div class="lgrid">${more.map(l => cardHTML(idx, l)).join('')}</div></section>` : ''}
      </article>
      ${toc.length >= 3 ? `<aside class="toc" aria-label="On this page"><b>On this page</b><ol>${toc.map(t => `<li><a href="#learn/${esc(slug)}" data-jump="${esc(t.id)}">${esc(t.text)}</a></li>`).join('')}</ol></aside>` : ''}
    </div>`;
    LB.wire(app);
    // headings jump without changing the route
    app.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById(a.dataset.jump); if (t) t.scrollIntoView({behavior: 'smooth'}); }));
    app.querySelectorAll('[data-go-topic]').forEach(a => a.addEventListener('click', () => { S.filter.topic = a.dataset.goTopic; }));
    markOpened(slug);
    const bar = document.getElementById('rb'), body = document.getElementById('lbody');
    const onScroll = () => {
      if (!bar.isConnected) { window.removeEventListener('scroll', onScroll); return; }
      const r = body.getBoundingClientRect(), total = r.height - window.innerHeight * .6;
      bar.style.width = Math.max(0, Math.min(100, (-r.top / Math.max(1, total)) * 100)) + '%';
    };
    window.addEventListener('scroll', onScroll, {passive: true}); onScroll();
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { markDone(slug); io.disconnect(); } });
      io.observe(document.getElementById('lend'));
    }
    document.title = lesson.title + ' · Learn · InsideMarket';
  }

  /* ---------- Home card ---------- */
  function homeCardHTML() {
    const idx = S.index;
    if (!idx || !(idx.lessons || []).length) return '';
    const L = idx.lessons, p = progress();
    const start = L.filter(l => l.start_here).sort((a, b) => a.order - b.order);
    const first = start.find(l => !p.done[l.slug]) || start[0];
    const featured = L.filter(l => l.featured && l !== first);
    const newest = [...L].sort((a, b) => (b.published_at || '').localeCompare(a.published_at || ''));
    const pick = [...featured, ...newest].filter((l, i, a) => l !== first && a.indexOf(l) === i).slice(0, first ? 2 : 4);
    return `<section class="card c12 home-learn" data-upd="none">
      <div class="card-h"><div><h2>Learn</h2><div class="sub">Short, free lessons that explain what you see on this site</div></div></div>
      ${first ? `<div class="hl-grid"><a class="hl-start" href="#learn/${esc(first.slug)}"><span class="eyebrow">${start.length > 1 && p.done[start[0].slug] ? 'Next in Start here' : 'Start here'}</span><b>${esc(first.title)}</b>${first.summary ? `<span>${esc(first.summary)}</span>` : ''}<span class="lnote">${first.minutes} min read</span></a>` : ''}
        ${pick.length ? `<div class="lgrid hl-cards${first ? ' two' : ''}">${pick.map(l => cardHTML(idx, l)).join('')}</div>` : ''}${first ? '</div>' : ''}
      <div class="cardlink"><a href="#learn">All ${L.length} lessons →</a></div></section>`;
  }
  /* Fill the Home card after the page draws (index may still be loading). */
  async function mountHome(host) {
    await index();
    if (!host.isConnected) return;
    const html = homeCardHTML();
    if (html) host.outerHTML = html; else host.remove();
  }

  /* ---------- "Learn about this" on other pages ---------- */
  async function mountRelated(host, tags) {
    const idx = await index();
    if (!host.isConnected) return;
    const want = new Set(tags);
    const rows = (idx.lessons || []).filter(l => (l.tags || []).some(t => want.has(t)) || want.has(l.topic)).slice(0, 4);
    if (!rows.length) { host.remove(); return; }
    host.className = 'learn-related';
    host.innerHTML = `<span class="lr-k">${svg('<path d="M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-7a3 3 0 0 0-3 3v11a2 2 0 0 1 2-2h8z"/>', 'ti')}Background reading (made-up numbers)</span>${rows.map(l => `<a href="#learn/${esc(l.slug)}">${esc(l.title)}</a>`).join('')}`;
  }

  /* app.js calls this from its router for #learn and #learn/<slug>. */
  function view(app, hash) {
    const slug = hash.startsWith('learn/') ? hash.slice(6) : '';
    return slug ? viewLesson(app, slug) : viewIndex(app);
  }
  return {view, mountHome, mountRelated, index};
})();
