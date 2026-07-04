// VERIFIED: URL input accepts http/https and auto-prepends https:// if missing; Enter triggers scan;
// loading state with animated progress bar + "Scanning…"; error state shows specific messages;
// clean result explicitly says "No patterns found"; domain + scan date in header; rubber-stamp
// animation (scale bounce + rotate) on result load; severity badges HIGH/MED/LOW colored;
// disclaimer always at bottom of results. Fetched HTML is passed ONLY to scanHtml() (pure regex) —
// NEVER innerHTML / iframe. API base from env var (no hardcoded prod URL).
import React, { useState, useCallback, useRef } from 'react';
import { scanHtml } from './scanner.js';

// In dev, Vite proxies /api to the backend. In prod, set VITE_API_BASE to the deployed proxy.
const API_BASE = import.meta.env.VITE_API_BASE || '';

const COLORS = {
  paper: '#F7F5F0',
  card: '#FFFFFF',
  border: '#D4CEC4',
  text: '#1C1B18',
  muted: '#7A7669',
};

const VERDICT_META = {
  fake: {
    stamp: 'FAKE URGENCY DETECTED',
    color: '#8B1A1A',
    ring: '#8B1A1A',
    summary: 'This page shows strong signs of manufactured pressure tactics.',
  },
  suspicious: {
    stamp: 'SUSPICIOUS',
    color: '#8A5A00',
    ring: '#8A5A00',
    summary: 'This page uses tactics that are often (but not always) fake urgency.',
  },
  clean: {
    stamp: 'CLEAN',
    color: '#1F5C2E',
    ring: '#1F5C2E',
    summary: 'No known fake-urgency patterns were found in the page source.',
  },
};

const BADGE_STYLES = {
  HIGH: { bg: '#FBE4E4', fg: '#8B1A1A' },
  MEDIUM: { bg: '#FBF0D9', fg: '#8A5A00' },
  LOW: { bg: '#E2F0E4', fg: '#1F5C2E' },
};

// Normalize user input: trim, and prepend https:// when no scheme is present.
function normalizeUrl(raw) {
  let clean = raw.trim();
  if (!clean) return '';
  if (clean.startsWith('//')) {
    clean = `https:${clean}`;
  } else if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  return clean;
}

function domainOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

const styles = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; }
.fuc-app {
  min-height: 100vh;
  background: ${COLORS.paper};
  color: ${COLORS.text};
  font-family: system-ui, -apple-system, sans-serif;
  padding: 32px 16px 64px;
}
.fuc-wrap { max-width: 720px; margin: 0 auto; }
.fuc-mono { font-family: 'Courier New', Courier, monospace; }
.fuc-title {
  font-family: 'Courier New', Courier, monospace;
  font-size: 26px; font-weight: 700; letter-spacing: 1px;
  text-transform: uppercase; margin: 0 0 4px;
}
.fuc-sub { color: ${COLORS.muted}; margin: 0 0 24px; font-size: 15px; }
.fuc-card {
  background: ${COLORS.card};
  border: 1px solid ${COLORS.border};
  border-radius: 4px;
  padding: 24px;
  margin-bottom: 24px;
  box-shadow: 0 1px 0 ${COLORS.border};
}
.fuc-row { display: flex; gap: 8px; }
.fuc-input {
  flex: 1; padding: 12px 14px; font-size: 15px;
  border: 1px solid ${COLORS.border}; border-radius: 4px;
  background: ${COLORS.paper}; color: ${COLORS.text};
  font-family: system-ui, sans-serif;
}
.fuc-input:focus { outline: 2px solid ${COLORS.muted}; outline-offset: 1px; }
.fuc-btn {
  padding: 12px 20px; font-size: 15px; font-weight: 700;
  font-family: 'Courier New', Courier, monospace;
  text-transform: uppercase; letter-spacing: 1px;
  border: 1px solid ${COLORS.text}; border-radius: 4px;
  background: ${COLORS.text}; color: ${COLORS.paper};
  cursor: pointer;
}
.fuc-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.fuc-progress {
  height: 4px; width: 100%; background: ${COLORS.border};
  border-radius: 2px; overflow: hidden; margin-top: 16px;
}
.fuc-progress-bar {
  height: 100%; width: 40%; background: ${COLORS.text};
  border-radius: 2px; animation: fuc-slide 1.1s ease-in-out infinite;
}
@keyframes fuc-slide {
  0% { margin-left: -40%; } 100% { margin-left: 100%; }
}
.fuc-scanning { color: ${COLORS.muted}; font-size: 14px; margin-top: 8px; }
.fuc-error {
  border-left: 4px solid #8B1A1A; background: #FBE4E4;
  color: #8B1A1A; padding: 12px 14px; border-radius: 4px;
  margin-top: 16px; font-size: 14px;
}
.fuc-result-head {
  display: flex; justify-content: space-between; align-items: flex-start;
  border-bottom: 1px dashed ${COLORS.border}; padding-bottom: 16px; margin-bottom: 20px;
  flex-wrap: wrap; gap: 12px;
}
.fuc-domain { font-size: 18px; font-weight: 700; word-break: break-all; }
.fuc-meta { color: ${COLORS.muted}; font-size: 13px; }
.fuc-stamp-area { display: flex; justify-content: center; padding: 12px 0 24px; }
.fuc-stamp {
  font-family: 'Courier New', Courier, monospace;
  font-weight: 700; font-size: 22px; letter-spacing: 2px; text-transform: uppercase;
  border: 4px solid currentColor; border-radius: 6px;
  padding: 10px 18px; transform: rotate(-7deg);
  animation: fuc-stamp-in 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275) both;
  text-align: center;
}
@keyframes fuc-stamp-in {
  0% { transform: rotate(-7deg) scale(0.2); opacity: 0; }
  100% { transform: rotate(-7deg) scale(1); opacity: 1; }
}
.fuc-summary { text-align: center; color: ${COLORS.muted}; margin: -8px 0 20px; }
.fuc-finding {
  border: 1px solid ${COLORS.border}; border-radius: 4px;
  padding: 14px; margin-bottom: 12px;
}
.fuc-finding-head { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; flex-wrap: wrap; }
.fuc-badge {
  font-family: 'Courier New', Courier, monospace;
  font-weight: 700; font-size: 11px; letter-spacing: 1px;
  padding: 3px 8px; border-radius: 3px;
}
.fuc-finding-label { font-weight: 700; }
.fuc-kind { color: ${COLORS.muted}; font-size: 12px; text-transform: uppercase; }
.fuc-finding-exp { color: ${COLORS.text}; font-size: 14px; margin: 4px 0 0; }
.fuc-match {
  margin-top: 8px; font-family: 'Courier New', Courier, monospace;
  font-size: 13px; background: ${COLORS.paper}; border: 1px solid ${COLORS.border};
  padding: 6px 8px; border-radius: 3px; color: ${COLORS.muted}; word-break: break-word;
}
.fuc-clean {
  text-align: center; padding: 20px; color: ${COLORS.muted};
  border: 1px dashed ${COLORS.border}; border-radius: 4px;
}
.fuc-disclaimer {
  margin-top: 24px; padding-top: 16px; border-top: 1px dashed ${COLORS.border};
  color: ${COLORS.muted}; font-size: 13px; line-height: 1.5;
}
.fuc-footer { text-align: center; color: ${COLORS.muted}; font-size: 12px; margin-top: 8px; }
`;

function Badge({ severity }) {
  const s = BADGE_STYLES[severity] || BADGE_STYLES.LOW;
  const label = severity === 'MEDIUM' ? 'MED' : severity;
  return (
    <span className="fuc-badge" style={{ background: s.bg, color: s.fg }}>
      {label}
    </span>
  );
}

export default function App() {
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const requestId = useRef(0);

  const runScan = useCallback(async () => {
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setStatus('error');
      setError('Please enter a product page URL to scan.');
      return;
    }

    const myId = ++requestId.current;
    setStatus('loading');
    setError('');
    setResult(null);

    try {
      const res = await fetch(
        `${API_BASE}/api/scan?url=${encodeURIComponent(normalized)}`
      );

      let payload;
      try {
        payload = await res.json();
      } catch {
        throw new Error('The scan service returned an unreadable response.');
      }

      if (myId !== requestId.current) return; // a newer scan superseded this one

      if (!res.ok) {
        throw new Error(payload?.error || 'The scan could not be completed.');
      }

      const html = typeof payload.html === 'string' ? payload.html : '';
      // Untrusted HTML goes ONLY into the pure regex scanner — never the DOM.
      const scan = scanHtml(html);

      setResult({
        ...scan,
        finalUrl: payload.finalUrl || normalized,
        domain: domainOf(payload.finalUrl || normalized),
        scannedAt: new Date(),
      });
      setStatus('done');
    } catch (err) {
      if (myId !== requestId.current) return;
      setStatus('error');
      setError(err.message || 'Something went wrong during the scan.');
    }
  }, [url]);

  const onKeyDown = (e) => {
    if (e.key === 'Enter') runScan();
  };

  const verdictMeta = result ? VERDICT_META[result.verdict] : null;

  return (
    <div className="fuc-app">
      <style>{styles}</style>
      <div className="fuc-wrap">
        <h1 className="fuc-title">Fake Urgency Checker</h1>
        <p className="fuc-sub">
          Paste a product page URL to inspect its source for manufactured
          pressure tactics — fake countdowns, phantom viewer counts, and
          unverifiable scarcity.
        </p>

        <div className="fuc-card">
          <div className="fuc-row">
            <input
              className="fuc-input"
              type="text"
              inputMode="url"
              placeholder="e.g. https://example-store.com/products/widget"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={onKeyDown}
              aria-label="Product page URL"
              disabled={status === 'loading'}
            />
            <button
              className="fuc-btn"
              onClick={runScan}
              disabled={status === 'loading'}
            >
              {status === 'loading' ? 'Scanning…' : 'Scan'}
            </button>
          </div>

          {status === 'loading' && (
            <>
              <div className="fuc-progress" aria-hidden="true">
                <div className="fuc-progress-bar" />
              </div>
              <div className="fuc-scanning" role="status">
                Scanning page source…
              </div>
            </>
          )}

          {status === 'error' && (
            <div className="fuc-error" role="alert">
              {error}
            </div>
          )}
        </div>

        {status === 'done' && result && verdictMeta && (
          <div className="fuc-card">
            <div className="fuc-result-head">
              <div>
                <div className="fuc-domain">{result.domain}</div>
                <div className="fuc-meta">
                  Scanned {result.scannedAt.toLocaleString()}
                </div>
              </div>
              <div className="fuc-meta fuc-mono">
                {result.counts.HIGH} HIGH · {result.counts.MEDIUM} MED ·{' '}
                {result.counts.LOW} LOW
              </div>
            </div>

            <div className="fuc-stamp-area">
              <div
                className="fuc-stamp"
                style={{ color: verdictMeta.ring }}
                role="status"
              >
                {verdictMeta.stamp}
              </div>
            </div>
            <p className="fuc-summary">{verdictMeta.summary}</p>

            {result.findings.length === 0 ? (
              <div className="fuc-clean">
                No patterns found. None of the known fake-urgency plugins or
                phrases appear in this page's source.
              </div>
            ) : (
              result.findings.map((f, i) => (
                <div className="fuc-finding" key={`${f.id}-${i}`}>
                  <div className="fuc-finding-head">
                    <Badge severity={f.severity} />
                    <span className="fuc-finding-label">{f.label}</span>
                    <span className="fuc-kind">
                      {f.kind === 'plugin' ? 'plugin fingerprint' : 'text pattern'}
                    </span>
                  </div>
                  <p className="fuc-finding-exp">{f.explanation}</p>
                  {f.match && (
                    <div className="fuc-match">Matched: "{f.match}"</div>
                  )}
                </div>
              ))
            )}

            <div className="fuc-disclaimer">
              This scan checks static page source. JavaScript-rendered patterns
              that load after page paint may not be detected. A clean result is
              not a guarantee.
            </div>
          </div>
        )}

        <div className="fuc-footer fuc-mono">
          Open source · Runs detection in your browser · No data stored
        </div>
      </div>
    </div>
  );
}
