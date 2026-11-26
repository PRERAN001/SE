/**
 * Format a date/timestamp string to a locale time string.
 * @param {string|number} dateString - ISO date string or unix timestamp
 * @returns {string} Formatted time string
 */
export function formatTime(dateString) {
  if (!dateString) return '—';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

/**
 * Format latency in milliseconds to a human-readable string.
 * @param {number|null} ms - Latency in milliseconds
 * @returns {string} Formatted latency
 */
export function formatLatency(ms) {
  if (ms === null || ms === undefined) return '— ms';
  if (ms < 1) return '< 1 ms';
  return `${Math.round(ms)} ms`;
}

/**
 * Format a clock string for display.
 * Accepts formats like "45:00", "90+3", seconds as number, etc.
 * @param {string|number} clockString - Clock value
 * @returns {string} Formatted clock
 */
export function formatClock(clockString) {
  if (clockString === null || clockString === undefined || clockString === '') return '—';
  if (typeof clockString === 'number') {
    const mins = Math.floor(clockString / 60);
    const secs = clockString % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return String(clockString);
}

/**
 * Return a human-readable label for an event type.
 * @param {string} type - Event type key
 * @returns {string} Human-readable label
 */
export function eventTypeLabel(type) {
  const labels = {
    goal: 'Goal',
    shot: 'Shot',
    card: 'Card',
    yellow_card: 'Yellow Card',
    red_card: 'Red Card',
    substitution: 'Substitution',
    foul: 'Foul',
    pass: 'Pass',
    possession: 'Possession',
    corner: 'Corner',
    period_change: 'Period Change',
    clock_update: 'Clock Update',
    score_update: 'Score Update',
    match_start: 'Match Started',
    offside: 'Offside',
    penalty: 'Penalty',
    kickoff: 'Kick Off',
    halftime: 'Half Time',
    fulltime: 'Full Time',
    var_review: 'VAR Review',
    injury: 'Injury',
    wicket: 'Wicket',
    boundary: 'Boundary',
    over: 'Over',
    run: 'Run',
    wide: 'Wide',
    noball: 'No Ball',
    catch: 'Catch',
    stumping: 'Stumping',
    lbw: 'LBW',
    correction: 'Correction',
    status: 'Status',
  };
  return labels[type] || type?.charAt(0).toUpperCase() + type?.slice(1) || 'Unknown';
}

/**
 * Return a CSS colour for an event type badge.
 * @param {string} type - Event type key
 * @returns {string} CSS colour value
 */
export function eventTypeColor(type) {
  const colors = {
    goal: '#22c55e',
    shot: '#38bdf8',
    card: '#eab308',
    yellow_card: '#eab308',
    red_card: '#ef4444',
    substitution: '#3b82f6',
    foul: '#f97316',
    pass: '#3b82f6',
    possession: '#06b6d4',
    corner: '#8b5cf6',
    period_change: '#64748b',
    clock_update: '#64748b',
    score_update: '#22c55e',
    match_start: '#06b6d4',
    offside: '#6366f1',
    penalty: '#ef4444',
    kickoff: '#06b6d4',
    halftime: '#64748b',
    fulltime: '#64748b',
    var_review: '#a855f7',
    injury: '#f43f5e',
    wicket: '#ef4444',
    boundary: '#22c55e',
    over: '#64748b',
    run: '#3b82f6',
    wide: '#f97316',
    noball: '#f97316',
    correction: '#f59e0b',
    status: '#94a3b8',
  };
  return colors[type] || '#94a3b8';
}

/**
 * Trigger a file download in the browser.
 * @param {string|Blob} content - File content
 * @param {string} filename - Desired filename
 * @param {string} mimeType - MIME type for the file
 */
export function downloadFile(content, filename, mimeType) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
