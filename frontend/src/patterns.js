// VERIFIED: Exports exactly two arrays — PLUGIN_FINGERPRINTS (9 entries) and TEXT_PATTERNS (8 entries),
// each with correct regex, severity, and plain-English explanation. Pure data, no side effects.

// Plugin fingerprints are tested against a search target built from all <script> src
// attributes plus all inline <script> bodies. Case-insensitive.
export const PLUGIN_FINGERPRINTS = [
  {
    id: 'hurrify',
    label: 'Hurrify',
    regex: /hurrify/i,
    severity: 'HIGH',
    explanation:
      'Shopify countdown app — defaults to "evergreen" mode where the timer resets to zero and loops forever, creating a phantom deadline.',
  },
  {
    id: 'beeketing',
    label: 'Beeketing',
    regex: /beeketing/i,
    severity: 'HIGH',
    explanation:
      'Plugin suite with a Countdown Cart module — the timer restarts each session.',
  },
  {
    id: 'fomo',
    label: 'Fomo',
    regex: /fomo\.com|cdn\.fomo|fomoshop/i,
    severity: 'HIGH',
    explanation:
      'Shows "3 people just bought this" — these counts are not verified against real orders.',
  },
  {
    id: 'nudgify',
    label: 'Nudgify',
    regex: /nudgify/i,
    severity: 'MEDIUM',
    explanation:
      'Urgency / social-proof widget. Activity shown may use historical estimates rather than live data.',
  },
  {
    id: 'provesrc',
    label: 'ProveSource',
    regex: /provesrc\.com/i,
    severity: 'MEDIUM',
    explanation: 'Social proof tool. Visitor counts may be inflated.',
  },
  {
    id: 'useproof',
    label: 'Proof (useproof)',
    regex: /useproof\.com/i,
    severity: 'MEDIUM',
    explanation:
      'Visitor counts reflect historical data, not necessarily live traffic.',
  },
  {
    id: 'ultimatecountdown',
    label: 'Ultimate Countdown',
    regex: /ultimatecountdown|ultimate-countdown/i,
    severity: 'MEDIUM',
    explanation:
      'Configurable evergreen timers that can restart indefinitely.',
  },
  {
    id: 'cartboost',
    label: 'CartBoost',
    regex: /cartboost/i,
    severity: 'MEDIUM',
    explanation: 'Urgency / scarcity app with a repeating-timer option.',
  },
  {
    id: 'pagefly',
    label: 'PageFly',
    regex: /pagefly/i,
    severity: 'LOW',
    explanation:
      'Page builder with countdown widgets — often misused to build fake timers.',
  },
];

// Text patterns are tested against the visible text of the page (scripts, styles,
// and tags stripped out first). Case-insensitive.
export const TEXT_PATTERNS = [
  {
    id: 'viewer_count',
    label: 'Live viewer count',
    regex: /\d+\s+people\s+(are\s+)?(currently\s+)?(viewing|watching)/i,
    severity: 'HIGH',
    explanation:
      'Visitor counts on product pages are almost always fabricated by plugins.',
  },
  {
    id: 'sales_stat',
    label: 'Recent sales statistic',
    regex: /\d+\s+(items?\s+)?sold\s+(in\s+the\s+last|past)\s+\d+/i,
    severity: 'HIGH',
    explanation: 'These figures typically come from plugins, not real order records.',
  },
  {
    id: 'low_stock',
    label: 'Low-stock warning',
    regex: /only\s+\d+\s+(left|remaining|in\s+stock)/i,
    severity: 'MEDIUM',
    explanation:
      'Can be real, but "Only 2 left" is a documented dark pattern used to rush buyers.',
  },
  {
    id: 'sale_ends',
    label: 'Sale-ends countdown',
    regex: /sale\s+ends?\s+in/i,
    severity: 'MEDIUM',
    explanation:
      'If this is a countdown, refresh the page to see if it resets to the same time.',
  },
  {
    id: 'offer_expires',
    label: 'Offer-expires countdown',
    regex: /offer\s+expires?\s+in/i,
    severity: 'MEDIUM',
    explanation: 'Same check — real deadlines do not reset when you refresh.',
  },
  {
    id: 'limited_time',
    label: 'Limited-time offer',
    regex: /limited[- ]time\s+offer/i,
    severity: 'LOW',
    explanation:
      'A genuine limited-time offer states an exact end date and time.',
  },
  {
    id: 'hurry',
    label: 'Pressure language ("hurry")',
    regex: /hurry[\s!,]/i,
    severity: 'LOW',
    explanation:
      'Pressure language designed to skip past rational decision-making.',
  },
  {
    id: 'selling_fast',
    label: 'Unverifiable scarcity',
    regex: /selling\s+fast|almost\s+gone|going\s+fast/i,
    severity: 'LOW',
    explanation: 'Unverifiable scarcity claim — no inventory data is cited.',
  },
];
