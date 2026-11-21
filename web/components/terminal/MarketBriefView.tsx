/**
 * The market brief, drawn from its data. Ported from EulerLab and trimmed for
 * InsideMarket: it says what happened, never what to do next. Forecasts,
 * levels to trade, scenarios, stock ideas, news tone, model notes and the
 * private "books" sections were removed (SEBI: no advice without an RA licence).
 *
 * `BriefCard` is the short form: headline, the titles and a link to the brief.
 */

'use client';

import type { MarketBrief } from '@/lib/api';
import { LastUpdated } from '@/components/terminal/ui';
import './marketbrief.css';

const TONE_WORD: Record<MarketBrief['tone'], string> = {
  weak: 'Leaning weak',
  supportive: 'Leaning supportive',
  mixed: 'Mixed',
  incomplete: 'Incomplete',
};

const WORD_MARK: Record<string, string> = { supportive: '+', neutral: '=', weak: '−', missing: '?' };

function Section({ title, children, open = true }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="mb-sec" open={open}>
      <summary>{title}</summary>
      <div className="mb-sec-body">{children}</div>
    </details>
  );
}

export function BriefCard({ brief, onOpen }: { brief: MarketBrief; onOpen: () => void }) {
  return (
    <div className="mb-card" data-tone={brief.tone}>
      <p className="mb-card-head">{brief.headline}</p>
      {brief.matters.length > 0 && (
        <ul className="mb-card-list">
          {brief.matters.map((m) => (
            <li key={m.key}>{m.title}</li>
          ))}
        </ul>
      )}
      <button type="button" className="agent-link" onClick={onOpen}>
        Open the brief
      </button>
    </div>
  );
}

export default function MarketBriefView({ brief, at }: { brief: MarketBrief; at?: string }) {
  const title =
    brief.mode === 'pre-open' ? 'Pre-open brief' : brief.mode === 'after-close' ? 'After-close note' : 'Markets closed';
  const u = brief.underneath;
  const under: [string, string[]][] = [
    ['Leading sectors', u.leading],
    ['Lagging sectors', u.lagging],
    ['New 52-week highs', u.new_highs],
    ['New 52-week lows', u.new_lows],
    ['Delivery spikes', u.delivery],
    [`Largest deals${u.deals_as_of ? ` (${u.deals_as_of})` : ''}`, u.deals],
  ];
  return (
    <article className="mb">
      <header className="mb-head" data-tone={brief.tone}>
        <div className="mb-meta">
          <span>{title}</span>
          <span>
            {brief.day} · data to {brief.as_of ?? '—'}
            {' · '}
            <LastUpdated at={at ?? brief.updated_at} />
          </span>
          <span className="mb-tone">{TONE_WORD[brief.tone]}</span>
        </div>
        <p className="mb-headline">{brief.headline}</p>
      </header>

      {(brief.story?.length ?? 0) > 0 && (
        <Section title="What happened in the last session">
          <ul className="mb-list">
            {brief.story?.map((s, i) => (
              <li key={`${i}-${s}`}>{s}</li>
            ))}
          </ul>
        </Section>
      )}

      {brief.review.length > 0 && (
        <Section title={brief.review_title ?? 'This morning vs the close'}>
          <ul className="mb-list">
            {brief.review.map((r, i) => (
              <li key={`${i}-${r}`}>{r}</li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="What matters today">
        {brief.matters.length === 0 ? (
          <p className="mb-quiet">Nothing is far from normal today.</p>
        ) : (
          <ol className="mb-matters">
            {brief.matters.map((m) => (
              <li key={m.key}>
                <b>{m.title}</b>
                <p className="mb-fact">{m.fact}</p>
                <p className="mb-meaning">{m.meaning}</p>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title="Expected one-day range">
        {brief.range.low !== undefined && (
          <div className="mb-range" role="img" aria-label={`One-day range ${brief.range.low} to ${brief.range.high}`}>
            <span>{brief.range.low.toLocaleString('en-IN')}</span>
            <div className="mb-range-bar">
              <i />
            </div>
            <span>{brief.range.high?.toLocaleString('en-IN')}</span>
            <small>One-day range if VIX is right (about two days in three), around {brief.range.close?.toLocaleString('en-IN')}</small>
          </div>
        )}
      </Section>

      <Section title="Coming up">
        <ul className="mb-list">
          {brief.coming_up.items.map((c, i) => (
            <li key={`${i}-${c.when}-${c.what}`}>
              <span className="mb-when">{c.when}</span> <b>{c.what}</b>
              <span className="mb-why"> {c.why}</span>
            </li>
          ))}
          {brief.coming_up.not_covered.map((n, i) => (
            <li key={`${i}-${n}`} className="mb-quiet">
              Not covered: {n}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Scorecard" open={false}>
        <div className="mb-score">
          {brief.rows.map((r) => (
            <div key={r.signal} className="mb-row" data-word={r.word}>
              <span className="mb-mark" aria-hidden="true">
                {WORD_MARK[r.word] ?? '?'}
              </span>
              <b>{r.signal}</b>
              <span className="mb-word">{r.word}</span>
              <span className="mb-val">{r.value}</span>
              {r.normal && <span className="mb-norm">normal: {r.normal}</span>}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Underneath" open={false}>
        <dl className="mb-under">
          {under
            .filter(([, v]) => v.length > 0)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v.join(' · ')}</dd>
              </div>
            ))}
          {u.flows && (
            <div>
              <dt>FII / DII cash</dt>
              <dd>{u.flows}</dd>
            </div>
          )}
        </dl>
      </Section>

      <Section title="Detail" open={false}>
        {brief.detail.map(([heading, lines]) => (
          <div key={heading} className="mb-detail">
            <h4>{heading}</h4>
            <ul className="mb-list">
              {lines.map((l, i) => (
                <li key={`${i}-${l}`}>{l}</li>
              ))}
            </ul>
          </div>
        ))}
        {brief.left_out.length > 0 && <p className="mb-quiet">Left out: {brief.left_out.join('; ')}</p>}
      </Section>
    </article>
  );
}
