const RELEASE_ORDER = ["nfp", "cpi", "ppi", "fomc"];
const SOURCE_LABELS = {
  fred_releases: "FRED API",
  bls_schedules: "BLS schedules",
  federal_reserve_fomc: "Federal Reserve",
  calendar_coverage: "12-month coverage",
  fred_history: "FRED history",
  fomc_history: "Fed history",
  gold_price_hourly: "Yahoo hourly",
  gold_price_daily: "Yahoo daily",
  historical_reactions: "Reaction database",
  fred_indicators: "FRED indicators",
  fomc_tone: "FOMC tone terms",
  official_release_outcomes: "Official release outcomes",
  reaction_statistics: "Reaction statistics",
  signal_engine: "Signal engine",
  confidence_engine: "Confidence engine",
};
const SOURCE_URLS = {
  fred_releases: "https://api.stlouisfed.org/fred/release/dates",
  bls_schedules: "https://www.bls.gov/schedule/news_release/",
  federal_reserve_fomc: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
  calendar_coverage: "https://www.bls.gov/schedule/news_release/",
  fred_history: "https://api.stlouisfed.org/fred/release/dates",
  fomc_history: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
  gold_price_hourly: "https://finance.yahoo.com/quote/GC=F/history",
  gold_price_daily: "https://finance.yahoo.com/quote/GC=F/history",
  historical_reactions: "./data/historical_reactions.json",
  fred_indicators: "https://api.stlouisfed.org/fred/series/observations",
  fomc_tone: "./data/fomc_tone_terms.json",
  official_release_outcomes: "./data/release_outcomes.json",
  reaction_statistics: "./data/reaction_statistics.json",
  signal_engine: "./data/signals.json",
  confidence_engine: "./data/confidence.json",
};

const app = document.querySelector("#app");
let calendar = { events: [], source_status: {}, generated_at: null };
let status = { sources: {}, generated_at: null };
let signals = { records: [], summary: {} };
let reactionHistory = { records: [] };
let trackRecord = { records: [], summary: {} };
let chainedCases = { records: [], summary: {} };
let confidence = { records: {}, validation: {}, indicator_reliability: [] };
let outcomes = { records: [] };
let reactionStats = { by_release_type: {} };
let countdownTimer;

function esc(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  }[char]));
}

function formatDate(value, timeZone = "Africa/Lagos") {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", month: "short", day: "numeric", year: "numeric",
  }).format(new Date(value));
}

function formatTime(value, timeZone = "Africa/Lagos") {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone, hour: "2-digit", minute: "2-digit", hour12: true, timeZoneName: "short",
  }).format(new Date(value));
}

function timePair(event) {
  return `<div class="time-pair"><span>${esc(formatTime(event.times?.et, "America/New_York"))}</span><span>${esc(formatTime(event.times?.wat, "Africa/Lagos"))}</span></div>`;
}

function sourceBadge(sourceKey, state) {
  const label = SOURCE_LABELS[sourceKey] || sourceKey || "Unknown source";
  const tone = state === "ok" ? "ok" : state === "fallback" ? "fallback" : state === "stale" ? "stale" : "off";
  return `<span class="source-badge ${tone}"><i></i>${esc(label)} · ${esc(state || "unavailable")}</span>`;
}

function pageLink(view, label) {
  return `<a class="nav-link" data-view="${view}" href="./?view=${view}">${label}</a>`;
}

function offlineNotice() {
  if (navigator.onLine !== false) return "";
  const generated = status.bundle_generated_at || status.generated_at || "not available";
  return `<div class="phase-notice" role="status"><span class="phase-number">OFFLINE</span><div><strong>Last-known data only</strong><p>The network is unavailable. This view is cached and is not live. Generated bundle: ${esc(generated)}.</p></div></div>`;
}

function nav(view) {
  return `${offlineNotice()}<nav class="nav" aria-label="Primary navigation">
    ${pageLink("home", "Overview")}
    ${pageLink("calendar", "Calendar")}
    ${pageLink("track", "Track Record")}
    ${pageLink("methodology", "Methodology")}
    ${pageLink("status", "Status")}
  </nav>`;
}

function phaseNotice() {
  return `<aside class="phase-notice"><span class="phase-number">04</span><div><strong>Task 4 / outcomes, reactions + offline shell</strong><p>Task 3 is complete. Task 4 is in progress: official actual/previous contracts, honest forecast-unavailable states, separate reaction statistics, first-60-minute OHLC excursions, verified-but-inactive DGS10, and a cautious PWA shell. Signals use the GC=F COMEX gold-futures proxy, not spot XAUUSD.</p></div><span class="notice-mark">/ /</span></aside>`;
}

function sourceSummary() {
  const sourceList = Object.entries(status.sources || {});
  const healthy = sourceList.filter(([, item]) => item.state === "ok").length;
  const total = sourceList.length;
  return `<div class="source-summary"><span class="summary-label">SOURCE HEALTH</span><strong>${healthy}/${total || 2} verified</strong><span class="summary-detail">Bundle ${esc(status.bundle_run_id || "not stamped")} · generated ${status.bundle_generated_at ? esc(formatDate(status.bundle_generated_at, "Africa/Lagos")) : "not yet"}</span></div>`;
}

function nextEvent() {
  const now = Date.now();
  return [...(calendar.events || [])].filter((event) => new Date(event.times?.et || event.date).getTime() >= now - 60 * 60 * 1000).sort((a, b) => new Date(a.times?.et || a.date) - new Date(b.times?.et || b.date))[0];
}

function countdown(event) {
  if (!event) return "—";
  const diff = new Date(event.times?.et || event.date).getTime() - Date.now();
  if (diff <= 0) return "IN PROGRESS";
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  return `${String(Math.max(0, hours)).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

function signalFor(event) {
  return (signals.records || []).find((item) => item.event_id === event?.id);
}

function signalClass(signal) {
  return signal?.signal === "BUY" ? "buy" : signal?.signal === "SELL" ? "sell" : "unsure";
}

function trackRecordLabel(signal) {
  const context = signal?.historical_context;
  if (!context) return "historical track record unavailable";
  return context.N ? `${Number(context.win_rate).toFixed(1)}% historical · N ${context.N}` : "historical N 0 · no graded cases";
}

function releaseStrip() {
  const byType = Object.fromEntries(RELEASE_ORDER.map((id) => [id, []]));
  for (const event of calendar.events || []) {
    if (byType[event.release_type]) byType[event.release_type].push(event);
  }
  return `<div class="release-strip">${RELEASE_ORDER.map((id) => {
    const event = byType[id].find((item) => new Date(item.times?.et || item.date) >= new Date());
    const label = id === "fomc" ? "FOMC" : id.toUpperCase();
    const signal = signalFor(event);
    return `<div class="release-cell"><span class="cell-label">${label}</span>${event ? `<strong>${esc(formatDate(event.times.et))}</strong><small>${esc(formatTime(event.times.et, "America/New_York"))} ET</small>${signal ? `<span class="signal-pill ${signalClass(signal)}">${esc(signal.signal)}</span>` : ""}` : `<strong class="muted">NOT AVAILABLE</strong><small>Awaiting verified source</small>`}</div>`;
  }).join("")}</div>`;
}

function eventRow(event, compact = false) {
  const sourceKey = event.source?.kind === "manual_fallback" ? "federal_reserve_fomc" : event.source?.kind === "bls_schedule" ? "bls_schedules" : event.source?.kind === "fred_api" ? "fred_releases" : event.release_type === "fomc" ? "federal_reserve_fomc" : "fred_releases";
  const state = status.sources?.[sourceKey]?.state || "unavailable";
  const signal = signalFor(event);
  return `<article class="event-row ${compact ? "compact" : ""}">
    <div class="event-date"><span>${esc(formatDate(event.times?.et || event.date, "America/New_York"))}</span><small>${esc(event.date)}</small></div>
    <div class="event-name"><span class="event-label">${esc(event.label)}</span><strong><a class="event-detail-link" href="./?view=release&id=${encodeURIComponent(event.id)}" data-view="release" data-release-id="${esc(event.id)}">${esc(event.name)}</a></strong><small>${esc(event.raw_label || "Verified release date")}</small></div>
    <div class="event-time"><span>ET ${esc(formatTime(event.times?.et, "America/New_York"))}</span><span>WAT ${esc(formatTime(event.times?.wat, "Africa/Lagos"))}</span></div>
    <div class="event-source">${sourceBadge(sourceKey, state)}${signal ? `<span class="signal-pill ${signalClass(signal)}">${esc(signal.signal)}</span><small class="signal-state">${esc(signal.lock_state.replaceAll("_", " "))}</small>` : ""}<a href="${esc(event.source?.url || SOURCE_URLS[sourceKey])}" target="_blank" rel="noreferrer">source ↗</a></div>
  </article>`;
}

function homeView() {
  const event = nextEvent();
  const signal = signalFor(event);
  return `${nav("home")}${phaseNotice()}${sourceSummary()}
    <section class="hero-grid">
      <div class="hero-copy"><p class="eyebrow">GOLD MACRO MONITOR / GC=F PROXY</p><h1>The next verified release.</h1><p class="lede">A source-first calendar for the events that move the gold conversation. Price data is GC=F COMEX gold futures, not spot XAUUSD. Dates are collected before the release; nothing is inferred when a source is missing.</p></div>
      <div class="next-card ${event ? "has-event" : "empty"}">
        <div class="card-top"><span>NEXT RELEASE</span><span class="lock-label">TASK 1 / ${esc(signal?.lock_state?.replaceAll("_", " ") || "SIGNAL ENGINE")}</span></div>
        ${event ? `<div class="next-type">${esc(event.label)} <span>/</span> ${esc(event.name)}</div><div class="countdown" data-countdown>${esc(countdown(event))}</div><div class="next-meta"><span>${esc(formatDate(event.times?.et, "America/New_York"))}</span>${timePair(event)}</div><div class="signal-callout ${signalClass(signal)}"><strong>${esc(signal?.signal || "UNSURE")}</strong><span>${esc(signal ? `${signal.lock_state.replaceAll("_", " ")} · score ${signal.model_score ?? "—"} · ${trackRecordLabel(signal)}` : "No signal record is available; the engine stays UNSURE.")}</span></div>${signal?.confidence ? `<div class="confidence-strip"><span>CONFIDENCE <strong>${Number(signal.confidence.confidence_pct).toFixed(1)}%</strong></span><span>CONVICTION <strong>${Number(signal.confidence.conviction_pct).toFixed(1)}%</strong></span></div>` : ""}` : `<div class="empty-title">No verified upcoming release data</div><p class="empty-copy">The dashboard will not invent dates. Add the FRED API key in GitHub Actions, or inspect Status for the exact source condition.</p>`}
      </div>
    </section>
    <section class="section-block"><div class="section-heading"><div><p class="eyebrow">ALL FOUR RELEASE LANES</p><h2>This week at a glance</h2></div><a class="text-link" data-view="calendar" href="./?view=calendar">Open calendar →</a></div>${releaseStrip()}</section>
    <section class="section-block"><div class="section-heading"><div><p class="eyebrow">RECENTLY VERIFIED</p><h2>Upcoming timeline</h2></div></div><div class="event-list">${(calendar.events || []).filter((item) => new Date(item.times?.et || item.date) >= new Date(Date.now() - 86400000)).slice(0, 4).map((item) => eventRow(item, true)).join("") || `<div class="empty-panel">No upcoming calendar records are available yet.</div>`}</div></section>`;
}

function calendarView() {
  const events = [...(calendar.events || [])].sort((a, b) => new Date(a.times?.et || a.date) - new Date(b.times?.et || b.date));
  return `${nav("calendar")}${phaseNotice()}<section class="page-heading"><p class="eyebrow">VERIFIED EVENT STREAM</p><h1>Macro calendar</h1><p>Every displayed date comes from FRED, the official BLS release schedules, or the Federal Reserve fallback file. The model does not infer missing dates.</p></section><div class="calendar-key"><span><i class="key-dot fred"></i>FRED release date</span><span><i class="key-dot fed"></i>Federal Reserve calendar</span><span><i class="key-dot fallback"></i>BLS/manual fallback</span></div><section class="event-list full-list">${events.map((item) => eventRow(item)).join("") || `<div class="empty-panel">No verified calendar records are available. Check Status for the source reason.</div>`}</section>`;
}

function statusView() {
  const sourceKeys = ["fred_releases", "bls_schedules", "federal_reserve_fomc", "calendar_coverage", "fred_history", "fomc_history", "gold_price_hourly", "gold_price_daily", "historical_reactions", "fred_indicators", "fomc_tone", "official_release_outcomes", "reaction_statistics", "signal_engine", "confidence_engine"];
  return `${nav("status")}<section class="page-heading"><p class="eyebrow">DATA PROVENANCE</p><h1>Status</h1><p>Health is reported per source. Stale means the last known data was kept after a failed refresh; unavailable means no verified records exist.</p></section><div class="status-grid">${sourceKeys.map((key) => {
    const item = status.sources?.[key] || { name: SOURCE_LABELS[key], state: "unavailable", detail: "No status has been recorded yet.", records: 0 };
    const sourceUrl = item.url || SOURCE_URLS[key];
    return `<article class="status-card ${esc(item.state)}"><div class="status-card-top">${sourceBadge(key, item.state)}<span class="status-count">${esc(item.records || 0)} records</span></div><h2>${esc(item.name || SOURCE_LABELS[key])}</h2><p>${esc(item.detail)}</p><dl><div><dt>LAST CHECKED</dt><dd>${item.last_checked ? esc(formatDate(item.last_checked, "Africa/Lagos")) : "Not recorded"}</dd></div><div><dt>MODE</dt><dd>${esc(item.mode || "—")}</dd></div></dl><a class="source-link" href="${esc(sourceUrl)}" target="_blank" rel="noreferrer">Open official source ↗</a></article>`;
  }).join("")}</div><section class="method-note"><span class="notice-mark">/ /</span><div><p class="eyebrow">HONESTY CHECK</p><h2>Missing data stays missing.</h2><p>Every vote carries its FRED vintage and observation date. A stale, missing, conflicting, or underpowered score becomes UNSURE. Historical reconstructions are labeled separately from live pre-release locks.</p></div></section>`;
}

function eventById(id) {
  return (calendar.events || []).find((item) => item.id === id);
}

function signalById(id) {
  return (signals.records || []).find((item) => item.event_id === id);
}

function historyById(id) {
  return (reactionHistory.records || []).find((item) => item.event_id === id);
}

function confidenceSummary(confidenceData) {
  if (!confidenceData) return `<div class="empty-panel">No confidence context is available. Direction remains UNSURE.</div>`;
  return `<div class="confidence-evidence"><div><span>DIRECTION</span><strong>${esc(confidenceData.direction || "UNSURE")}</strong></div><div><span>CONVICTION</span><strong>${Number(confidenceData.conviction_pct ?? 0).toFixed(1)}%</strong></div><div><span>HIT RATE p</span><strong>${Number(confidenceData.hit_rate_pct ?? confidenceData.confidence_pct ?? 0).toFixed(1)}%</strong></div><div><span>N</span><strong>${esc(confidenceData.similar_case_N ?? 0)}</strong></div><div><span>MEASURE</span><strong>${esc(confidenceData.win_measure || "not graded")}</strong></div></div><p class="detail-copy">Estimated from historical data. Not a guarantee. ${esc(confidenceData.method || "")}</p>`;
}

function task3Breakdown() {
  const rows = (signals.records || []).reduce((all, item) => {
    const type = item.release_type;
    if (!all[type]) all[type] = { total: 0, BUY: 0, SELL: 0, UNSURE: 0, neutral: 0, votes: 0, missing: 0, nBelow8: 0, band: 0 };
    const row = all[type];
    row.total += 1;
    row[item.signal] = (row[item.signal] || 0) + 1;
    row.votes += Number(item.available_votes || 0);
    row.missing += Number(item.missing_indicators || 0);
    if (item.signal === "UNSURE") {
      if (Number(item.available_votes || 0) < 3) row.votesCause = (row.votesCause || 0) + 1;
      else if (Number(item.missing_fraction || 0) > 0.4) row.missingCause = (row.missingCause || 0) + 1;
      else if (Number(item.model_score) > -2 && Number(item.model_score) < 2) row.neutral += 1;
    }
    const n = Number(item.confidence?.prior_case_N || 0);
    const hit = Number(item.confidence?.similar_hit_rate_shrunk);
    if (n < 8) row.nBelow8 += 1;
    if (Number.isFinite(hit) && hit >= 45 && hit <= 55) row.band += 1;
    return all;
  }, {});
  return RELEASE_ORDER.map((type) => {
    const row = rows[type] || { total: 0, BUY: 0, SELL: 0, UNSURE: 0, neutral: 0, votesCause: 0, missingCause: 0, nBelow8: 0, band: 0, votes: 0 };
    const avgVotes = row.total ? (row.votes / row.total).toFixed(1) : "—";
    return `<tr><td>${esc(type.toUpperCase())}</td><td>${row.BUY}</td><td>${row.SELL}</td><td>${row.UNSURE}</td><td>${row.votesCause || 0}</td><td>${row.missingCause || 0}</td><td>${row.neutral}</td><td>${row.nBelow8}</td><td>${row.band}</td><td>${avgVotes}</td></tr>`;
  }).join("");
}

function task3Table() {
  return `<div class="table-wrap"><table class="evidence-table"><thead><tr><th>Type</th><th>BUY</th><th>SELL</th><th>UNSURE</th><th>&lt;3 votes</th><th>&gt;40% missing</th><th>Neutral score</th><th>N&lt;8</th><th>45–55% hit</th><th>Avg usable</th></tr></thead><tbody>${task3Breakdown()}</tbody></table></div><p class="detail-copy">N&lt;8 and 45–55% are reported diagnostics, not new signal gates. Existing score, vote, and missing-data thresholds remain unchanged.</p>`;
}

function reliabilityTable(confidenceData) {
  const rows = confidenceData?.reliability || [];
  if (!rows.length) return `<div class="empty-panel">No correlation rows are available.</div>`;
  return `<div class="table-wrap"><table class="evidence-table"><thead><tr><th>Indicator</th><th>rho</th><th>p</th><th>N</th><th>Weight</th><th>Status</th></tr></thead><tbody>${rows.map((item) => `<tr><td>${esc(item.label || item.series_id)}<small>${esc(item.series_id)}</small></td><td>${item.spearman_rho == null ? "—" : Number(item.spearman_rho).toFixed(3)}</td><td>${item.p_value == null ? "—" : Number(item.p_value).toFixed(3)}</td><td>${esc(item.N)}</td><td>${Number(item.weight_raw || 0).toFixed(3)}</td><td>${esc(item.status)}<small>${esc(item.treatment || "")}</small></td></tr>`).join("")}</tbody></table></div>`;
}

function validationBanner() {
  const validation = confidence.validation?.walk_forward_out_of_sample || confidence.validation?.in_sample;
  if (!validation) return `<div class="empty-panel">Validation results are not available.</div>`;
  return `<div class="method-note"><span class="notice-mark">/ /</span><div><p class="eyebrow">DIRECTIONAL VALIDATION / WALK-FORWARD</p><h2>${validation.win_rate == null ? "—" : `${Number(validation.win_rate).toFixed(1)}%`} hit rate · N ${esc(validation.N || 0)}</h2><p>Binomial two-sided p-value versus 50%: ${validation.binomial_p_value_vs_50 == null ? "—" : Number(validation.binomial_p_value_vs_50).toFixed(3)}. ${esc(validation.chance_interpretation || "No demonstrated edge yet at this sample size.")}</p></div></div>`;
}

function currentReleaseId() {
  const queryId = new URLSearchParams(window.location.search).get("id");
  if (queryId) return queryId;
  const match = window.location.pathname.match(/\/release\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function outcomeById(id) {
  return (outcomes.records || []).find((item) => item.event_id === id);
}

function outcomeValue(item) {
  if (!item || item.state !== "available") return `<span class="muted">UNAVAILABLE</span><small>${esc(item?.reason || "No official value is available.")}</small>`;
  return `<strong>${esc(item.value ?? "—")}</strong><small>${esc(item.observation_date || item.release_timestamp || item.units || "official source")}</small>`;
}

function outcomePanel(outcome) {
  if (!outcome) return `<section class="section-block detail-section"><div class="empty-panel">No Task 4 outcome contract is available for this release.</div></section>`;
  return `<section class="section-block detail-section"><div class="section-heading"><div><p class="eyebrow">TASK 4 / OFFICIAL RELEASE DATA</p><h2>Actual, previous, forecast</h2></div><span class="status-count">${esc(outcome.retrieved_at || "not retrieved")}</span></div><div class="outcome-grid"><div><span>ACTUAL</span>${outcomeValue(outcome.actual)}</div><div><span>PREVIOUS</span>${outcomeValue(outcome.previous)}</div><div><span>FORECAST</span>${outcomeValue(outcome.forecast)}</div></div><p class="detail-copy">Actual and previous values use official BLS/Federal Reserve artifacts only. Forecast is never fabricated. Source: <a class="source-link" href="${esc(outcome.source_url || outcome.actual?.source_url || "#")}" target="_blank" rel="noreferrer">official source ↗</a></p></section>`;
}

function excursionPanel(history) {
  const excursion = history?.first_60m_excursion;
  if (!excursion) return `<section class="section-block detail-section"><div class="section-heading"><div><p class="eyebrow">TASK 4 / FIRST 60-MINUTE EXCURSION</p><h2>Unavailable</h2></div></div><p class="detail-copy">Hourly OHLC data was unavailable for this release. No spike value was guessed. This measure is separate from close-to-close reaction and uses GC=F, not spot XAUUSD.</p></section>`;
  return `<section class="section-block detail-section"><div class="section-heading"><div><p class="eyebrow">TASK 4 / FIRST 60-MINUTE EXCURSION</p><h2>OHLC range after release</h2></div><span class="status-count">${esc(excursion.interval)}</span></div><div class="outcome-grid"><div><span>REFERENCE</span><strong>${Number(excursion.reference.price).toFixed(3)}</strong><small>${esc(excursion.reference.timestamp)}</small></div><div><span>HIGH / TIME</span><strong>${Number(excursion.highest_high.price).toFixed(3)}</strong><small>${esc(excursion.highest_high.timestamp)}</small></div><div><span>LOW / TIME</span><strong>${Number(excursion.lowest_low.price).toFixed(3)}</strong><small>${esc(excursion.lowest_low.timestamp)}</small></div><div><span>EXCURSIONS</span><strong>+${Number(excursion.upward_excursion_pct).toFixed(3)}% / ${Number(excursion.downward_excursion_pct).toFixed(3)}%</strong><small>high-low ${Number(excursion.high_low_range_pct).toFixed(3)}%</small></div></div><p class="detail-copy">Reference is the last hourly close before release. High, low, and range are first-60-minute OHLC statistics, not the close-to-close reaction. GC=F proxy.</p></section>`;
}

function reactionStatsTable() {
  const rows = [];
  for (const type of RELEASE_ORDER) {
    const measures = reactionStats.by_release_type?.[type];
    if (!measures) continue;
    for (const key of ["hourly_reaction", "daily_reaction"]) {
      const item = measures[key];
      rows.push(`<tr><td>${type.toUpperCase()}</td><td>${key === "hourly_reaction" ? "Hourly 60m" : "Daily close-to-close"}</td><td>${esc(item.N)}</td><td>${item.average_pct == null ? "—" : Number(item.average_pct).toFixed(3)}%</td><td>${item.median_pct == null ? "—" : Number(item.median_pct).toFixed(3)}%</td><td>${item.minimum_pct == null ? "—" : Number(item.minimum_pct).toFixed(3)}%</td><td>${item.maximum_pct == null ? "—" : Number(item.maximum_pct).toFixed(3)}%</td><td>${item.typical_range_pct.p25 == null ? "—" : `${Number(item.typical_range_pct.p25).toFixed(3)}% to ${Number(item.typical_range_pct.p75).toFixed(3)}%`}</td></tr>`);
    }
  }
  return `<div class="table-wrap"><table class="evidence-table"><thead><tr><th>Type</th><th>Measure</th><th>N</th><th>Avg</th><th>Median</th><th>Min</th><th>Max</th><th>Typical range</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

function releaseDetailView() {
  const id = currentReleaseId();
  const event = eventById(id);
  const signal = signalById(id);
  const historical = historyById(id);
  const record = (trackRecord.records || []).find((item) => item.event_id === id);
  const title = event?.name || signal?.release_name || historical?.release_name || "Release detail";
  const label = event?.label || signal?.release_label || historical?.release_label || "RELEASE";
  const indicators = signal?.leading_indicators || historical?.leading_indicators || [];
  const reaction = historical?.price_reaction || record?.reaction;
  const context = signal?.historical_context || historical?.historical_context || record?.historical_context_at_lock;
  const outcome = outcomeById(id);
  const badge = signal ? `<span class="signal-pill ${signalClass(signal)}">${esc(signal.signal)}</span>` : record ? `<span class="signal-pill ${signalClass(record)}">${esc(record.signal)}</span>` : `<span class="signal-pill unsure">UNSURE</span>`;
  const confidenceData = signal?.confidence || confidence.records?.[id];
  const measureSummary = confidence.measure_summary?.[signal?.release_type || historical?.release_type || ""];
  const unsurenote = signal?.signal === "UNSURE" ? `<p class="detail-copy"><strong>Why UNSURE:</strong> ${esc(signal.reason || "No directional score cleared the unchanged thresholds.")} Usable votes: ${esc(signal.available_votes ?? "—")}/${esc(signal.leading_indicators?.length ?? "—")}; missing or stale: ${esc(signal.missing_indicators ?? "—")}.</p>` : "";
  return `${nav("release")}<section class="page-heading"><p class="eyebrow">RELEASE DETAIL / ${esc(label)}</p><h1>${esc(title)}</h1><p>${event ? `${esc(formatDate(event.times?.et || event.date, "America/New_York"))} · ${esc(formatTime(event.times?.et, "America/New_York"))} ET · ${esc(formatTime(event.times?.wat, "Africa/Lagos"))} WAT` : "No verified calendar record is available for this ID."}</p><p class="detail-copy">Price data is GC=F COMEX gold futures, not spot XAUUSD.</p></section>
    <section class="detail-grid"><article class="detail-card"><div class="detail-card-top"><span class="eyebrow">SIGNAL STATE</span>${badge}</div><h2>${esc(signal?.lock_state?.replaceAll("_", " ") || record?.grade || historical?.signal_state || "Not recorded")}</h2><p>${esc(signal?.reason || record?.grade_reason || historical?.signal_reason || "This release has no live locked record.")}</p>${unsurenote}<dl><div><dt>SCORE</dt><dd>${esc(signal?.model_score ?? record?.model_score ?? historical?.model_score ?? "—")}</dd></div><div><dt>VOTE STRENGTH</dt><dd>${esc(signal?.vote_strength ?? confidenceData?.vote_strength ?? "—")}</dd></div><div><dt>VINTAGE</dt><dd>${esc(signal?.data_vintage || record?.data_vintage || historical?.signal_data_vintage || "—")}</dd></div><div><dt>HISTORICAL N</dt><dd>${esc(context?.N ?? "—")}</dd></div></dl></article><article class="detail-card"><div class="detail-card-top"><span class="eyebrow">POST-RELEASE REACTION</span><span class="status-count">${esc(reaction?.measure || "not graded")}</span></div><h2>${esc(record?.grade || historical?.grade || "UNSURE-skipped")}</h2><p>${reaction ? `Direction ${esc(reaction.direction || "—")} · return ${reaction.return_pct == null ? "—" : `${Number(reaction.return_pct).toFixed(3)}%`}` : "A reaction is only added after the release and a usable gold observation."}</p><p class="detail-copy">Hourly and daily reactions are kept separate. ${measureSummary ? `Type counts: hourly N ${esc(measureSummary.hourly_N)}, daily N ${esc(measureSummary.daily_N)}; selected ${esc(measureSummary.selected_measure)}.` : ""}</p><a class="source-link" href="./?view=track">Open immutable track record ↗</a></article></section>
    <section class="section-block detail-section"><div class="section-heading"><div><p class="eyebrow">TASK 3 / CONFIDENCE + COVERAGE EVIDENCE</p><h2>Directional context</h2></div></div>${confidenceSummary(confidenceData)}</section><section class="section-block detail-section"><div class="section-heading"><div><p class="eyebrow">CORRELATION RESEARCH</p><h2>Indicator reliability for ${esc(label)}</h2></div><span class="status-count">same reaction measure</span></div>${reliabilityTable(confidenceData)}</section><section class="section-block detail-section"><div class="section-heading"><div><p class="eyebrow">INDICATOR EVIDENCE</p><h2>Votes at the cutoff</h2></div><span class="status-count">${esc(signal?.data_vintage || historical?.signal_data_vintage || "No vintage")}</span></div><div class="indicator-list">${indicators.map((item) => `<article class="indicator-row"><div><strong>${esc(item.series_id)}</strong><span>${esc(item.label || "Indicator")}</span></div><div><span class="indicator-value">${item.value == null ? "—" : esc(item.value)}</span><small>${esc(item.vote_label || item.status || "unavailable")} · ${esc(item.observation_date || "no observation")}</small></div></article>`).join("") || `<div class="empty-panel">No indicator votes are recorded for this release.</div>`}</div></section>${outcomePanel(outcome)}${excursionPanel(historical)}`;
}

function trackRecordView() {
  const summary = trackRecord.summary || {};
  const records = trackRecord.records || [];
  const chainSummary = chainedCases.summary || {};
  return `${nav("track")}<section class="page-heading"><p class="eyebrow">PUBLIC LEDGER / APPEND-ONLY</p><h1>Track record</h1><p>Only signals captured during a live pre-release lock can enter this ledger. Historical reconstructions remain separate research data.</p></section><section class="metric-grid"><div class="metric-card"><span>WIN RATE</span><strong>${summary.win_rate == null ? "—" : `${Number(summary.win_rate).toFixed(1)}%`}</strong><small>N ${esc(summary.N || 0)}</small></div><div class="metric-card"><span>WINS</span><strong>${esc(summary.wins || 0)}</strong><small>Directional cases</small></div><div class="metric-card"><span>LOSSES</span><strong>${esc(summary.losses || 0)}</strong><small>Directional cases</small></div><div class="metric-card"><span>SKIPPED</span><strong>${esc(summary.skipped || 0)}</strong><small>UNSURE / no reaction</small></div></section><section class="section-block"><div class="section-heading"><div><p class="eyebrow">IMMUTABLE RECORDS</p><h2>Locked calls</h2></div><span class="status-count">${records.length} records</span></div>${records.length ? `<div class="event-list">${records.map((item) => `<article class="event-row compact"><div class="event-date"><span>${esc(item.release_date)}</span><small>${esc(item.release_type)}</small></div><div class="event-name"><strong><a class="event-detail-link" href="./?view=release&id=${encodeURIComponent(item.event_id)}" data-view="release" data-release-id="${esc(item.event_id)}">${esc(item.release_name || item.event_id)}</a></strong><small>${esc(item.signal)} · locked ${esc(item.locked_at || "—")}</small></div><div class="event-time"><span>${esc(item.grade)}</span><span>${item.reaction?.return_pct == null ? "—" : `${Number(item.reaction.return_pct).toFixed(3)}%`}</span></div><div class="event-source"><span class="signal-pill ${item.grade === "WIN" ? "buy" : item.grade === "LOSS" ? "sell" : "unsure"}">${esc(item.grade)}</span></div></article>`).join("")}</div>` : `<div class="empty-panel">No live signal has completed the full lock-and-reaction cycle yet. This is an honest empty ledger, not a reconstructed backtest.</div>`}</section><section class="section-block"><div class="section-heading"><div><p class="eyebrow">CHAINED CASES</p><h2>Separate chain statistics</h2></div><span class="status-count">N ${esc(chainSummary.N || 0)}</span></div><p class="detail-copy">A chain pairs consecutive immutable locked records within the configured gap. It is directional only when both component records have WIN or LOSS grades; UNSURE-skipped cases remain visible.</p></section>`;
}

function trackFilter() {
  const value = new URLSearchParams(window.location.search).get("type");
  return RELEASE_ORDER.includes(value) ? value : "all";
}

function trackRecordViewFinal() {
  const filter = trackFilter();
  const summary = trackRecord.summary || {};
  const records = (trackRecord.records || []).filter((item) => filter === "all" || item.release_type === filter);
  const research = (signals.records || []).filter((item) => item.mode === "historical_reconstruction" && (filter === "all" || item.release_type === filter));
  const chainSummary = chainedCases.summary || {};
  const filterLinks = [{id: "all", label: "All"}, ...RELEASE_ORDER.map((id) => ({id, label: id.toUpperCase()}))].map((item) => `<a class="filter-link ${filter === item.id ? "active" : ""}" href="./?view=track&type=${item.id}" data-view="track" data-track-filter="${item.id}">${item.label}</a>`).join("");
  const liveRows = records.length ? `<div class="event-list">${records.map((item) => `<article class="event-row compact"><div class="event-date"><span>${esc(item.release_date)}</span><small>${esc(item.release_type)}</small></div><div class="event-name"><strong><a class="event-detail-link" href="./?view=release&id=${encodeURIComponent(item.event_id)}" data-view="release">${esc(item.release_name || item.event_id)}</a></strong><small>${esc(item.signal)} · locked ${esc(item.locked_at || "—")}</small></div><div class="event-time"><span>${esc(item.grade)}</span><span>${item.reaction?.return_pct == null ? "—" : `${Number(item.reaction.return_pct).toFixed(3)}%`}</span></div><div class="event-source"><span class="signal-pill ${item.grade === "WIN" ? "buy" : item.grade === "LOSS" ? "sell" : "unsure"}">${esc(item.grade)}</span></div></article>`).join("")}</div>` : `<div class="empty-panel">No immutable live records match this filter. Historical reconstructions are not inserted into this ledger.</div>`;
  const researchRows = research.length ? `<div class="event-list">${research.slice(0, 12).map((item) => `<article class="event-row compact"><div class="event-date"><span>${esc(item.release_date)}</span><small>${esc(item.release_type)}</small></div><div class="event-name"><strong><a class="event-detail-link" href="./?view=release&id=${encodeURIComponent(item.event_id)}" data-view="release">${esc(item.release_name || item.event_id)}</a></strong><small>historical reconstruction · vintage ${esc(item.data_vintage || "—")}</small></div><div class="event-time"><span>${esc(item.signal)}</span><span>score ${esc(item.model_score ?? "—")}</span></div><div class="event-source"><span class="signal-pill ${signalClass(item)}">${esc(item.grade || "UNSURE-skipped")}</span></div></article>`).join("")}</div>` : `<div class="empty-panel">No research reconstruction matches this filter.</div>`;
  return `${nav("track")}<section class="page-heading"><p class="eyebrow">PUBLIC LEDGER / ARCHIVE FILTER</p><h1>Track record</h1><p>Immutable live calls and Phase 3 historical reconstructions are displayed in separate sections. A blank public ledger is an honest result.</p></section>${validationBanner()}<div class="filter-links" aria-label="Track record filters">${filterLinks}</div><section class="metric-grid"><div class="metric-card"><span>LIVE WIN RATE</span><strong>${summary.win_rate == null ? "—" : `${Number(summary.win_rate).toFixed(1)}%`}</strong><small>N ${esc(summary.N || 0)}</small></div><div class="metric-card"><span>WINS</span><strong>${esc(summary.wins || 0)}</strong><small>Immutable live cases</small></div><div class="metric-card"><span>LOSSES</span><strong>${esc(summary.losses || 0)}</strong><small>Immutable live cases</small></div><div class="metric-card"><span>CHAIN N</span><strong>${esc(chainSummary.N || 0)}</strong><small>Separate chained cases</small></div></section><section class="section-block"><div class="section-heading"><div><p class="eyebrow">IMMUTABLE RECORDS</p><h2>Locked calls</h2></div><span class="status-count">${records.length} records</span></div>${liveRows}</section><section class="section-block"><div class="section-heading"><div><p class="eyebrow">RESEARCH ARCHIVE</p><h2>Historical reconstructions</h2></div><span class="status-count">${research.length} shown</span></div>${researchRows}<p class="detail-copy">These records use historical FRED vintages and the free GC=F proxy. They are research context, not immutable public calls and not a guarantee of future results.</p></section>`;
}

function methodologyView() {
  return `${nav("methodology")}<section class="page-heading"><p class="eyebrow">METHOD / CONFIGURATION</p><h1>Methodology</h1><p>Gold Macro Signal is a source-first educational research tool. It refuses to fill missing inputs with guesses.</p></section>${validationBanner()}<section class="method-grid"><article class="method-card"><span class="eyebrow">01 / CALENDAR</span><h2>Release timing</h2><p>NFP, CPI, and PPI use verified FRED release dates at 8:30 AM ET. FOMC uses the Federal Reserve calendar at 2:00 PM ET. Every page shows ET and WAT.</p></article><article class="method-card"><span class="eyebrow">02 / VOTES</span><h2>Indicator rules</h2><p>Each release has configured FRED series, lookbacks, native-unit thresholds, and a gold-bias direction. Every vote carries its vintage and observation date. FOMC also uses a derived DGS2−DFF spread and a deterministic statement-tone change when official statements are available.</p></article><article class="method-card"><span class="eyebrow">03 / SIGNAL</span><h2>BUY / SELL / UNSURE</h2><p>BUY requires weighted score at least 2. SELL requires weighted score at most -2. At least 3 usable votes are required and missing or stale indicators must not exceed 40%. The original unweighted integer is retained as vote strength. These thresholds were not loosened.</p></article><article class="method-card"><span class="eyebrow">04 / CONFIDENCE</span><h2>Exact conviction formula</h2><p>For same-type, same-direction, score-window cases: p=(wins+5)/(N+10); edge=max(0,p−0.5)×200; sufficiency=min(1,N/20); conviction=edge×sufficiency. Hit rate p, direction, N, and the win measure are shown even for UNSURE.</p></article><article class="method-card"><span class="eyebrow">05 / CORRELATION</span><h2>Indicator research</h2><p>Each release detail shows Spearman rho, p-value, N, weight, and validation treatment for every configured indicator. Positive validated relationships increase the directional multiplier; underpowered rows are marked unvalidated.</p></article><article class="method-card"><span class="eyebrow">06 / WALK-FORWARD</span><h2>Point-in-time validation</h2><p>Historical walk-forward contexts use only earlier releases for both case outcomes and correlation weights. In-sample results use the full historical sample for comparison. A binomial two-sided test against 50% is shown separately.</p></article><article class="method-card"><span class="eyebrow">07 / REACTION</span><h2>Gold measurement</h2><p>Hourly 60-minute and daily close-to-close reactions are stored separately. The signal uses hourly when that release type has at least 8 directional hourly cases; otherwise it uses daily and labels that choice. GC=F is a COMEX gold-futures proxy, not spot XAUUSD.</p></article></section><section class="section-block"><div class="section-heading"><div><p class="eyebrow">TASK 3 / DIAGNOSTIC EVIDENCE</p><h2>Why signals are UNSURE</h2></div><span class="status-count">thresholds unchanged</span></div>${task3Table()}</section><section class="section-block"><div class="section-heading"><div><p class="eyebrow">TASK 4 / REACTION STATISTICS</p><h2>Hourly and daily, never mixed</h2></div><span class="status-count">25th–75th percentile typical range</span></div>${reactionStatsTable()}<p class="detail-copy">Source: Yahoo Finance via yfinance, symbol GC=F, with generated time and interval in <a class="source-link" href="./?view=status">Status</a>. Average, median, minimum, maximum, and typical range are calculated separately for each release type and measure. DGS10 is verified through FRED but remains inactive because its nominal-rate exposure is not separately justified beyond the active DFII10 rationale.</p></section><section class="method-note"><span class="notice-mark">/ /</span><div><p class="eyebrow">LIMITS</p><h2>Research, not advice.</h2><p>Estimated from historical data. Not a guarantee. FRED vintages are not a licensed real-time consensus feed. GC=F is a COMEX futures proxy, not spot XAUUSD. The recent NFP miss is retained as a loss and is not used as a hand-tuned exception. Forecasts remain unavailable unless sourced from an explicit manual entry.</p></div></section>`;
}

function getView() {
  const query = new URLSearchParams(window.location.search).get("view");
  if (query && ["home", "calendar", "status", "track", "release", "methodology"].includes(query)) return query;
  const path = window.location.pathname.replace(/\/+$/, "");
  if (path.endsWith("/calendar")) return "calendar";
  if (path.endsWith("/status")) return "status";
  if (path.endsWith("/track-record")) return "track";
  if (path.endsWith("/methodology")) return "methodology";
  if (path.includes("/release/")) return "release";
  return "home";
}

function render() {
  if (status.load_error) {
    app.innerHTML = `${nav("home")}<section class="page-heading"><p class="eyebrow">DATA LOAD ERROR</p><h1>Verified data could not be loaded.</h1><p>The dashboard stopped instead of showing partial or stale values as if they were current.</p></section><section class="method-note load-error" role="alert"><span class="notice-mark">!</span><div><p class="eyebrow">FILES TO CHECK</p><ul>${(status.load_error.files || []).map((item) => `<li><strong>${esc(item.file)}</strong>: ${esc(item.error || item.reason || "unknown error")}</li>`).join("")}</ul><p>Reload after the source or hosting problem is resolved. The last successful generated timestamp was ${esc(status.load_error.generated_at || "not available")}.</p></div></section>`;
    return;
  }
  const view = getView();
  app.innerHTML = view === "calendar" ? calendarView() : view === "status" ? statusView() : view === "track" ? trackRecordViewFinal() : view === "release" ? releaseDetailView() : view === "methodology" ? methodologyView() : homeView();
  document.querySelectorAll("[data-view]").forEach((link) => {
    link.classList.toggle("active", link.dataset.view === view);
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const next = link.dataset.view;
      const filter = link.dataset.trackFilter ? `&type=${encodeURIComponent(link.dataset.trackFilter)}` : "";
      history.pushState({}, "", `./?view=${next}${filter}`);
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  if (countdownTimer) clearInterval(countdownTimer);
  if (view === "home" && nextEvent()) {
    countdownTimer = setInterval(() => {
      const target = document.querySelector("[data-countdown]");
      if (target) target.textContent = countdown(nextEvent());
    }, 1000);
  }
}

async function loadData() {
  const dataFiles = [
    ["data/calendar.json", "calendar"],
    ["data/status.json", "status"],
    ["data/signals.json", "signals"],
    ["data/historical_reactions.json", "reactionHistory"],
    ["data/track_record.json", "trackRecord"],
    ["data/chained_cases.json", "chainedCases"],
    ["data/confidence.json", "confidence"],
    ["data/release_outcomes.json", "outcomes"],
    ["data/reaction_statistics.json", "reactionStats"],
  ];
  try {
    const results = await Promise.all(dataFiles.map(async ([file]) => {
      try {
        const response = await fetch(`./${file}`, { cache: "no-store" });
        if (!response.ok) return { file, error: `HTTP ${response.status} ${response.statusText}` };
        try {
          return { file, value: await response.json() };
        } catch (error) {
          return { file, error: `invalid JSON (${error.message})` };
        }
      } catch (error) {
        return { file, error: `network request failed (${error.message})` };
      }
    }));
    const failures = results.filter((item) => item.error);
    if (failures.length) {
      status = { sources: {}, generated_at: null, load_error: { files: failures, generated_at: "not available" } };
    } else {
      const values = Object.fromEntries(results.map((item) => [item.file, item.value]));
      calendar = values["data/calendar.json"];
      status = values["data/status.json"];
      signals = values["data/signals.json"];
      reactionHistory = values["data/historical_reactions.json"];
      trackRecord = values["data/track_record.json"];
      chainedCases = values["data/chained_cases.json"];
      confidence = values["data/confidence.json"];
      outcomes = values["data/release_outcomes.json"];
      reactionStats = values["data/reaction_statistics.json"];
    }
  } catch (error) {
    calendar = { events: [], source_status: {}, generated_at: null };
    status = { sources: {}, generated_at: null, load_error: { files: [{ file: "application", error: error.message }], generated_at: "not available" } };
    signals = { records: [], summary: {} };
    reactionHistory = { records: [] };
    trackRecord = { records: [], summary: {} };
    chainedCases = { records: [], summary: {} };
    confidence = { records: {}, validation: {}, indicator_reliability: [] };
    outcomes = { records: [] };
    reactionStats = { by_release_type: {} };
  }
  render();
}

window.addEventListener("popstate", render);
loadData();
