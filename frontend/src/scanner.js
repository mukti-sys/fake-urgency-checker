// VERIFIED: Detection functions are pure (take an HTML string, return a plain array/object — no
// side effects, no DOM, never touches innerHTML). Verdict logic: any HIGH -> "fake",
// any MEDIUM -> "suspicious", else "clean". Runs entirely client-side.
import { PLUGIN_FINGERPRINTS, TEXT_PATTERNS } from './patterns.js';

// Build the search target used for plugin fingerprinting: all src="..." attributes
// plus all inline <script> bodies, joined into one string.
function buildScriptSearchTarget(html) {
  const scriptSrcs = html.match(/src=["'][^"']*["']/gi) ?? [];
  const scriptBodies = html.match(/<script[^>]*>[\s\S]*?<\/script>/gi) ?? [];
  return [...scriptSrcs, ...scriptBodies].join(' ');
}

// Strip scripts, styles, and tags to approximate the page's visible text.
function extractVisibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Pure: string -> array of plugin findings.
export function detectPlugins(html) {
  const target = buildScriptSearchTarget(html);
  const findings = [];
  for (const fp of PLUGIN_FINGERPRINTS) {
    if (fp.regex.test(target)) {
      findings.push({
        kind: 'plugin',
        id: fp.id,
        label: fp.label,
        severity: fp.severity,
        explanation: fp.explanation,
      });
    }
  }
  return findings;
}

// Pure: string -> array of text-pattern findings, each with the matched snippet.
export function detectTextPatterns(html) {
  const visible = extractVisibleText(html);
  const findings = [];
  for (const pattern of TEXT_PATTERNS) {
    const match = visible.match(pattern.regex);
    if (match) {
      findings.push({
        kind: 'text',
        id: pattern.id,
        label: pattern.label,
        severity: pattern.severity,
        explanation: pattern.explanation,
        match: match[0].trim().slice(0, 120),
      });
    }
  }
  return findings;
}

// Verdict from a list of findings.
export function computeVerdict(findings) {
  if (findings.some((f) => f.severity === 'HIGH')) return 'fake';
  if (findings.some((f) => f.severity === 'MEDIUM')) return 'suspicious';
  return 'clean';
}

const SEVERITY_ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 };

// Top-level pure scan: string -> { verdict, findings, counts }.
export function scanHtml(html) {
  const safeHtml = typeof html === 'string' ? html : '';
  const findings = [
    ...detectPlugins(safeHtml),
    ...detectTextPatterns(safeHtml),
  ].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  const verdict = computeVerdict(findings);

  const counts = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const f of findings) counts[f.severity] += 1;

  return { verdict, findings, counts };
}
