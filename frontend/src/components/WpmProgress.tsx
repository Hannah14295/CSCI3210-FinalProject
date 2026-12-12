import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { describeError, downloadRaceHistory, request } from '../api';
import { wpmProgressSchema } from '../types';
import type { WpmResult } from '../types';
import { Notice } from './Notice';

const dateLabel = (date: string) => new Date(date).toLocaleString();

export function WpmProgress() {
  const { token } = useAuth();
  const [rows, setRows] = useState<WpmResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  async function exportHistory() {
    if (!token) return;
    setDownloading(true);
    setDownloadError('');
    try { await downloadRaceHistory(token); }
    catch (problem) { setDownloadError(describeError(problem)); }
    finally { setDownloading(false); }
  }

  useEffect(() => {
    if (selected !== null) dialog.current?.showModal();
  }, [selected]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    request('wpm-progress/', wpmProgressSchema, token, { signal: controller.signal })
      .then(data => { setRows(data.results); setSelected(null); })
      .catch(problem => { if (!controller.signal.aborted) setError(describeError(problem)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, refresh]);

  const max = Math.max(10, Math.ceil(Math.max(0, ...rows.map(row => row.wpm)) / 10) * 10);
  const first = rows.length ? Date.parse(rows[0].finished_at) : 0;
  const last = rows.length ? Date.parse(rows[rows.length - 1].finished_at) : 0;
  const points = rows.map((row, index) => ({
    ...row,
    x: rows.length === 1 ? 440 : 70 + (last === first
      ? index / (rows.length - 1)
      : (Date.parse(row.finished_at) - first) / (last - first)) * 740,
    y: 285 - row.wpm / max * 250,
  }));
  const active = rows.find(row => row.id === selected);

  return (
    <section className="arena wpm-progress" aria-labelledby="progress-title">
      <div className="section-heading">
        <div><h1 id="progress-title">Your WPM progress</h1><p className="muted">Your last 50 completed races, from oldest to newest.</p></div>
        <div className="progress-actions">
          <button type="button" className="button subtle" disabled={downloading || !token} onClick={() => void exportHistory()}>
            {downloading ? 'Downloading…' : 'Download history as CSV'}
          </button>
          <button className="button subtle" disabled={loading} onClick={() => setRefresh(value => value + 1)}>{loading ? '↻ Refreshing…' : '↻ Refresh'}</button>
        </div>
      </div>
      <Notice message={error} />
      <Notice message={downloadError} />
      <div className="panel wpm-chart-panel" aria-busy={loading}>
        {loading ? <p role="status">Loading your progress…</p>
          : error ? <p>Use Refresh to try again.</p>
          : !rows.length ? <div className="empty"><h2>Your progress starts here</h2><p>Finish a race to add your first WPM score.</p></div>
          : <>
            <p className="muted">Select a point to view its race and score.</p>
            <div className="wpm-chart-scroll">
              <svg viewBox="0 0 850 345" className="wpm-chart" role="group" aria-label="WPM over time. Select a race point for details.">
                <text x="12" y="20" className="wpm-axis-label">WPM</text>
                {[0, 1, 2, 3, 4].map(tick => {
                  const y = 285 - tick / 4 * 250;
                  return <g key={tick}>
                    <line x1="70" y1={y} x2="810" y2={y} className="wpm-grid" />
                    <text x="58" y={y + 5} textAnchor="end" className="wpm-axis-label">{max * tick / 4}</text>
                  </g>;
                })}
                <polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} className="wpm-line" />
                {points.map(point => <circle key={point.id} cx={point.x} cy={point.y}
                  r={active?.id === point.id ? 7 : 5} className="wpm-point" tabIndex={0} role="button"
                  aria-haspopup="dialog"
                  aria-label={`Race #${point.race_id}: ${point.wpm.toFixed(2)} WPM, ${dateLabel(point.finished_at)}`}
                  onClick={() => setSelected(point.id)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(point.id); }
                  }}>
                  <title>{`${dateLabel(point.finished_at)} — ${point.wpm.toFixed(2)} WPM`}</title>
                </circle>)}
                <text x="70" y="315" className="wpm-axis-label">{new Date(rows[0].finished_at).toLocaleDateString()}</text>
                {rows.length > 1 && <text x="810" y="315" textAnchor="end" className="wpm-axis-label">{new Date(rows[rows.length - 1].finished_at).toLocaleDateString()}</text>}
                <text x="440" y="340" textAnchor="middle" className="wpm-axis-label">Race finish date</text>
              </svg>
            </div>
            {rows.length === 1 && <p className="muted">Finish another race to start seeing your trend.</p>}
          </>}
      </div>
      <dialog ref={dialog} className="race-results-dialog" aria-labelledby="progress-result-title"
        onClose={() => setSelected(null)}>
        <div className="results-heading">
          <div><span className="eyebrow">RACE #{active?.race_id}</span><h2 id="progress-result-title">Your race score</h2></div>
          <button type="button" className="button subtle" autoFocus aria-label="Close race score"
            onClick={() => dialog.current?.close()}>×</button>
        </div>
        {active && <>
          <section className="winner-card">
            <h3>Words per minute</h3>
            <strong>{active.wpm.toFixed(2)} WPM</strong>
          </section>
          <p className="muted">Finished {dateLabel(active.finished_at)}</p>
        </>}
        <div className="results-actions">
          <button type="button" className="button subtle" onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </dialog>
    </section>
  );
}
