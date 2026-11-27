/* Lesson blocks renderer, shared by the site's Learn pages and the admin preview.
   Blocks come from the bucket already cleaned by the server (inline HTML is an
   allowlist of b/i/u/code/a/br/sub/sup); plain fields are escaped here. */
const LB = (() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  const TONE = {tip: 'Tip', note: 'Note', warning: 'Careful', key: 'Key point'};
  const ICON = {
    tip: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
    note: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>',
    warning: '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/>',
    key: '<path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z"/>'
  };
  const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const cap = c => c ? `<figcaption>${c}</figcaption>` : '';

  function block(b, o) {
    const src = s => o.base + s;
    switch (b.type) {
      case 'heading': return b.level === 3 ? `<h3 id="h-${esc(b.id)}">${esc(b.text)}</h3>` : `<h2 id="h-${esc(b.id)}">${esc(b.text)}</h2>`;
      case 'text': return `<p>${b.html}</p>`;
      case 'list': { const t = b.style === 'number' ? 'ol' : 'ul'; return `<${t}>${b.items.map(i => `<li>${i}</li>`).join('')}</${t}>`; }
      case 'image': return `<figure class="lb-img${b.wide ? ' wide' : ''}"><img src="${esc(src(b.src))}" alt="${esc(b.alt)}" loading="lazy" decoding="async">${cap(b.caption)}</figure>`;
      case 'video':
        if (b.provider === 'file') return `<figure class="lb-video"><video src="${esc(src(b.src))}" controls preload="metadata" playsinline></video>${cap(b.caption)}</figure>`;
        return `<figure class="lb-video"><button class="lb-play" type="button" data-provider="${esc(b.provider)}" data-vid="${esc(b.video_id)}" aria-label="Play video${b.title ? ': ' + esc(b.title) : ''}">` +
          (b.provider === 'youtube' ? `<img src="https://i.ytimg.com/vi/${esc(b.video_id)}/hqdefault.jpg" alt="" loading="lazy">` : '') +
          `<span class="lb-playicon">${svg('<path d="M8 5v14l11-7z" fill="currentColor"/>')}</span></button>${cap(b.caption)}</figure>`;
      case 'callout': return `<aside class="lb-callout lb-${esc(b.tone)}">${svg(ICON[b.tone] || ICON.note)}<div><b>${esc(b.title || TONE[b.tone] || 'Note')}</b><p>${b.html}</p></div></aside>`;
      case 'quote': return `<blockquote class="lb-quote"><p>${b.html}</p>${b.cite ? `<cite>${esc(b.cite)}</cite>` : ''}</blockquote>`;
      case 'table': {
        const [head, ...rest] = b.header ? b.rows : [null, ...b.rows];
        return `<figure class="lb-table"><div class="lb-scroll"><table>${head ? `<thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead>` : ''}<tbody>${rest.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${cap(b.caption)}</figure>`;
      }
      case 'formula': return `<figure class="lb-formula"><code>${esc(b.text)}</code>${cap(b.caption)}</figure>`;
      case 'file': return `<a class="lb-file" href="${esc(src(b.src))}" download="${esc(b.name)}">${svg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M12 12v6M9 15l3 3 3-3"/>')}<span><b>${esc(b.name)}</b><small>PDF${b.size ? ' · ' + kb(b.size) : ''}</small></span></a>`;
      case 'divider': return '<hr class="lb-hr">';
      case 'quiz': return `<section class="lb-quiz" data-answer="${Number(b.answer) || 0}"><p class="q"><b>Quick check:</b> ${esc(b.question)}</p><div class="opts">${b.options.map((x, i) => `<button type="button" data-i="${i}">${esc(x)}</button>`).join('')}</div><p class="why" hidden>${b.explain || ''}</p></section>`;
      default: return '';
    }
  }

  function render(blocks, opts) {
    const o = Object.assign({base: '/learn/'}, opts || {});
    return (blocks || []).map(b => block(b, o)).join('');
  }

  // Videos load only when played; quizzes answer in place. No inline handlers (strict CSP).
  function wire(root) {
    root.querySelectorAll('.lb-play').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.vid, yt = btn.dataset.provider === 'youtube';
      const f = document.createElement('iframe');
      f.src = yt ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : `https://player.vimeo.com/video/${encodeURIComponent(id)}?autoplay=1&dnt=1`;
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.title = 'Video';
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      btn.replaceWith(f);
    }, {once: true}));
    root.querySelectorAll('.lb-quiz').forEach(q => {
      const right = Number(q.dataset.answer);
      q.querySelectorAll('.opts button').forEach(b => b.addEventListener('click', () => {
        q.querySelectorAll('.opts button').forEach(x => { x.disabled = true; x.classList.toggle('right', Number(x.dataset.i) === right); });
        if (Number(b.dataset.i) !== right) b.classList.add('wrong');
        const why = q.querySelector('.why');
        why.insertAdjacentHTML('afterbegin', `<b>${Number(b.dataset.i) === right ? 'Correct.' : 'Not quite.'}</b> `);
        why.hidden = false;
      }));
    });
  }

  function toc(blocks) { return (blocks || []).filter(b => b.type === 'heading' && b.level === 2).map(b => ({id: 'h-' + b.id, text: b.text})); }

  return {render, wire, toc, esc};
})();
