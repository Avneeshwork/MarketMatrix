/* Legal pages (SEBI review items 3 and 4, owner 2026-11-27): #disclaimer, #privacy, #terms, #contact.
   Static text, no data fetch. The footer in shell.html links to all four. */
const LEGAL = (() => {
  /* the public contact address; empty until the owner picks one (never a personal address) */
  const CONTACT_EMAIL = 'avneeshworkspace@gmail.com';
  const UPDATED = '27 Nov 2026';
  const mail = CONTACT_EMAIL ? `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>` : '<b>coming soon</b> (we are setting up a contact address)';
  const NOT_REG = 'InsideMarket is not registered with SEBI as an Investment Adviser or a Research Analyst.';
  const FNO = 'SEBI’s study of individual traders in equity futures and options found that about 9 in 10 lost money between FY22 and FY24, and losses grew with how much they traded.';

  const PAGES = {
    disclaimer: ['Disclaimer', `
      <p><b>${NOT_REG}</b> Nothing on this site is investment advice, research, or a recommendation to buy, sell or hold any security, derivative or other product.</p>
      <h2>Information and education only</h2>
      <p>InsideMarket shows end-of-day market data, company filings and lessons so you can understand how markets work and research for yourself. We do not know your finances, goals or risk tolerance, so nothing here can be suitable advice for you. Talk to a SEBI-registered Investment Adviser before you invest.</p>
      <h2>No ratings, targets or calls</h2>
      <p>We publish no ratings, target prices, stop-losses, trade ideas or lists of stocks to buy. Screens, rankings and filters only sort numbers by rules you choose. Labels such as “leading”, “downtrend” or “elevated” describe what has happened by a stated rule, not what will happen.</p>
      <h2>Past performance</h2>
      <p>Returns, charts and history describe the past. Past performance does not indicate future results.</p>
      <h2>Derivatives carry high risk</h2>
      <p>${FNO} Futures and options use margin, so you can lose more than you put in. The strategy builder uses made-up numbers for learning, not today’s prices.</p>
      <h2>Data may be wrong or late</h2>
      <p>Data comes from NSE end-of-day files, company filings, the Press Information Bureau, the GDELT Project and NewsData.io. It is published after the market closes and may be delayed, incomplete or wrong. Check important figures with the exchange or the company before you rely on them.</p>
      <h2>Third-party news</h2>
      <p>Headlines are written by other publishers and link to the original. We have not checked them and do not endorse any view in them. We hide headlines that pass on buy or sell calls.</p>
      <p>Investments in the securities market are subject to market risks. Read all related documents carefully before investing.</p>`],
    privacy: ['Privacy', `
      <p>InsideMarket has no accounts, sign-ups, forms, advertising or analytics, and sets no cookies. We do not collect your name, email address or phone number.</p>
      <h2>What stays in your browser</h2>
      <p>If you read lessons, your browser keeps a small note of which lessons you opened and finished (in its local storage, under the name <code>im-learn</code>) so the Learn page can show “Read”. It never leaves your device. Clear your browser’s site data to remove it.</p>
      <h2>Services your browser contacts</h2>
      <ul>
        <li><b>Hosting (Cloudflare).</b> Like any website host, it receives your IP address and browser details to deliver pages and stop abuse.</li>
        <li><b>Google Fonts.</b> The page loads its typeface from Google, which receives your IP address.</li>
        <li><b>YouTube and Vimeo.</b> A lesson with a video shows a YouTube preview image; the video itself loads from YouTube (privacy-enhanced mode) or Vimeo only when you press play.</li>
        <li><b>Links to publishers.</b> When you open a headline, you leave InsideMarket and that site’s own privacy policy applies.</li>
      </ul>
      <h2>Your rights</h2>
      <p>Because we hold no personal data about you, there is nothing for us to correct or delete. For any privacy question, write to ${mail}.</p>`],
    terms: ['Terms of use', `
      <p>By using InsideMarket you agree to these terms.</p>
      <h2>What the site is</h2>
      <p>A free, information-only view of the Indian stock market with lessons. ${NOT_REG} Read the <a href="#disclaimer">disclaimer</a>; it is part of these terms.</p>
      <h2>Your decisions are your own</h2>
      <p>You are responsible for your investment and trading decisions and their results. Do not treat anything here as advice or as a reason to buy or sell.</p>
      <h2>No guarantee</h2>
      <p>The site and its data are provided as they are, without any promise that they are complete, correct, current or always available. To the extent the law allows, InsideMarket is not liable for any loss arising from using the site or relying on it.</p>
      <h2>Fair use of the site</h2>
      <p>Do not scrape the site in bulk, overload it, or try to break its security. Market data belongs to its sources (such as NSE) and headlines to their publishers; do not republish them from here.</p>
      <h2>Changes</h2>
      <p>We may update these terms; the date below shows the latest version. These terms are governed by the laws of India.</p>`],
    contact: ['Contact', `
      <p>Questions, corrections or complaints about the site: ${mail}.</p>
      <p>We cannot answer questions about what to buy or sell, or give advice on your investments. ${NOT_REG}</p>
      <p>If you see a data error, tell us the page, the figure and the date, and we will check it against the source.</p>`],
  };

  const isLegal = h => Object.prototype.hasOwnProperty.call(PAGES, h);
  function view(app, h) {
    const [title, body] = PAGES[h];
    app.innerHTML = `<article class="card legal"><h1>${title}</h1>${body}<p class="legal-upd">Last updated ${UPDATED}</p>
      <nav class="legal-nav" aria-label="Legal">${Object.entries(PAGES).map(([k, [t]]) => k === h ? `<b>${t}</b>` : `<a href="#${k}">${t}</a>`).join('')}</nav></article>`;
    document.title = title + ' · InsideMarket';
  }
  return {isLegal, view, FNO};
})();
