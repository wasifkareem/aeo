'use client';
import { useMemo, useState } from 'react';

const STATUS_META = {
  'competitors win': ['bad', 'Competitors win'],
  'nobody named': ['warn', 'Nobody named'],
  sometimes: ['info', 'Sometimes'],
  strong: ['good', 'Strong'],
  'no data': ['neutral', 'No data'],
};

const ORDER = ['competitors win', 'nobody named', 'sometimes', 'strong', 'no data'];
const SHORT = (e) => ({ chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity' }[e] || e);

export default function ReportQuestions({ questions, engines }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  const sorted = useMemo(
    () => [...questions].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)),
    [questions],
  );

  const counts = useMemo(
    () => Object.fromEntries(ORDER.map((s) => [s, questions.filter((q) => q.status === s).length])),
    [questions],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sorted.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (q && !item.text.toLowerCase().includes(q) && !String(item.group || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sorted, filter, search]);

  const total = Math.max(1, questions.length);
  const segs = [
    ['competitors win', 'var(--bad)', counts['competitors win']],
    ['nobody named', 'var(--warn)', counts['nobody named']],
    ['sometimes', 'var(--brand)', counts.sometimes],
    ['strong', 'var(--good)', counts.strong],
  ];

  return (
    <div className="stack">
      <div className="card card-tight stack-sm">
        <div className="seg-bar">
          {segs.map(([key, color, n]) => (
            n > 0 ? <span key={key} style={{ width: `${(n / total) * 100}%`, background: color }} title={`${key}: ${n}`} /> : null
          ))}
        </div>
        <div className="row" style={{ gap: 16 }}>
          {segs.map(([key, color, n]) => (
            <span key={key} className="xs muted row-tight">
              <span style={{ width: 8, height: 8, borderRadius: 99, background: color, display: 'inline-block' }} />
              {STATUS_META[key][1]} <strong className="mono" style={{ color: 'var(--ink)' }}>{n}</strong>
            </span>
          ))}
        </div>
      </div>

      <div className="tablewrap">
        <div className="filter-bar noprint">
          <div className="tab-group">
            <button type="button" className={`tab-btn${filter === 'all' ? ' active' : ''}`} onClick={() => setFilter('all')}>
              All <span className="tab-count">{questions.length}</span>
            </button>
            {ORDER.filter((s) => counts[s] > 0).map((s) => (
              <button type="button" key={s} className={`tab-btn${filter === s ? ' active' : ''}`} onClick={() => setFilter(s)}>
                {STATUS_META[s][1]} <span className="tab-count">{counts[s]}</span>
              </button>
            ))}
          </div>
          <input
            type="search"
            className="search-input"
            placeholder="Search questions…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <table>
          <thead>
            <tr>
              <th>Question</th>
              <th>Outcome</th>
              {engines.map((e) => <th key={e} className="num">{SHORT(e)}</th>)}
              <th>Competitors named</th>
              <th>Top cited sources</th>
            </tr>
          </thead>
          <tbody>
            {visible.length ? visible.map((q) => {
              const [tone, label] = STATUS_META[q.status] || ['neutral', q.status];
              return (
                <tr key={q.i}>
                  <td style={{ maxWidth: 400 }}>
                    <div style={{ fontWeight: 500, color: 'var(--ink)' }}>{q.text}</div>
                    {q.group ? <span className="xs subtle">{q.group}</span> : null}
                  </td>
                  <td><span className={`pill ${tone}`}>{label}</span></td>
                  {engines.map((e) => {
                    const cell = q.per?.[e];
                    if (!cell?.n) return <td key={e} className="num subtle">–</td>;
                    const hit = cell.named > 0;
                    return (
                      <td key={e} className="num" style={{ color: hit ? 'var(--good)' : 'var(--ink-3)', fontWeight: hit ? 600 : 400 }}>
                        {cell.named}/{cell.n}
                      </td>
                    );
                  })}
                  <td className="small muted">
                    {q.competitors.length ? q.competitors.slice(0, 3).map((c) => c.name).join(', ') : <span className="subtle">–</span>}
                  </td>
                  <td className="xs mono subtle">
                    {q.topSources.length ? q.topSources.slice(0, 3).map((d) => d.domain).join(', ') : '–'}
                  </td>
                </tr>
              );
            }) : (
              <tr>
                <td colSpan={4 + engines.length} style={{ textAlign: 'center', padding: '28px 14px' }} className="muted">
                  No questions match your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
