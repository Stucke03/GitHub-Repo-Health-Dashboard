import {
  parseRepoInput,
  parseSearchInput,
  formatCompactNumber,
  formatDuration,
  formatHours,
  formatRelativeDate
} from './scoring.js';
import {
  fetchRepoHealthReport,
  fetchUserPublicRepos,
  getSampleReport,
  getStoredToken,
  setStoredToken
} from './api.js';

const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 56; // 351.86

const state = {
  currentReport: null,
  history: [],
  userRepos: [],
  activeUsername: null,
  isLoading: false
};

const els = {
  repoForm: document.getElementById('repoForm'),
  repoInput: document.getElementById('repoInput'),
  analyzeBtn: document.getElementById('analyzeBtn'),
  analyzeBtnText: document.getElementById('analyzeBtnText'),
  statusBanner: document.getElementById('statusBanner'),
  rateLimitBadge: document.getElementById('rateLimitBadge'),
  rateLimitText: document.getElementById('rateLimitText'),

  userReposPanel: document.getElementById('userReposPanel'),
  userReposTitle: document.getElementById('userReposTitle'),
  userReposSubtitle: document.getElementById('userReposSubtitle'),
  userReposFilter: document.getElementById('userReposFilter'),
  closeUserReposBtn: document.getElementById('closeUserReposBtn'),
  userReposGrid: document.getElementById('userReposGrid'),

  tokenBtn: document.getElementById('tokenBtn'),
  tokenBtnLabel: document.getElementById('tokenBtnLabel'),
  tokenDialog: document.getElementById('tokenDialog'),
  closeTokenDialog: document.getElementById('closeTokenDialog'),
  patInput: document.getElementById('patInput'),
  savePatBtn: document.getElementById('savePatBtn'),
  clearPatBtn: document.getElementById('clearPatBtn'),

  themeToggle: document.getElementById('themeToggle'),
  themeIconSun: document.getElementById('themeIconSun'),
  themeIconMoon: document.getElementById('themeIconMoon'),

  repoLink: document.getElementById('repoLink'),
  repoVisibility: document.getElementById('repoVisibility'),
  demoModeBadge: document.getElementById('demoModeBadge'),
  repoDescription: document.getElementById('repoDescription'),
  metaStars: document.getElementById('metaStars'),
  metaForks: document.getElementById('metaForks'),
  metaOpenIssues: document.getElementById('metaOpenIssues'),
  metaLicense: document.getElementById('metaLicense'),
  metaLanguage: document.getElementById('metaLanguage'),
  metaLastPush: document.getElementById('metaLastPush'),

  exportJsonBtn: document.getElementById('exportJsonBtn'),
  exportMdBtn: document.getElementById('exportMdBtn'),
  shareLinkBtn: document.getElementById('shareLinkBtn'),

  gaugeProgress: document.getElementById('gaugeProgress'),
  overallScore: document.getElementById('overallScore'),
  overallGrade: document.getElementById('overallGrade'),
  summaryReadmeScore: document.getElementById('summaryReadmeScore'),
  summaryReadmeBar: document.getElementById('summaryReadmeBar'),
  summaryCiScore: document.getElementById('summaryCiScore'),
  summaryCiBar: document.getElementById('summaryCiBar'),
  summaryIssueScore: document.getElementById('summaryIssueScore'),
  summaryIssueBar: document.getElementById('summaryIssueBar'),

  readmeScoreBadge: document.getElementById('readmeScoreBadge'),
  readmeWords: document.getElementById('readmeWords'),
  readmeSections: document.getElementById('readmeSections'),
  readmeCodeBlocks: document.getElementById('readmeCodeBlocks'),
  readmeChecklist: document.getElementById('readmeChecklist'),

  ciScoreBadge: document.getElementById('ciScoreBadge'),
  ciPassRate: document.getElementById('ciPassRate'),
  ciWorkflowCount: document.getElementById('ciWorkflowCount'),
  ciAvgDuration: document.getElementById('ciAvgDuration'),
  ciRunsStrip: document.getElementById('ciRunsStrip'),
  ciRunsList: document.getElementById('ciRunsList'),

  issueScoreBadge: document.getElementById('issueScoreBadge'),
  issueMedianResponse: document.getElementById('issueMedianResponse'),
  issueMedianClose: document.getElementById('issueMedianClose'),
  issueResponseRate: document.getElementById('issueResponseRate'),
  issueSampleList: document.getElementById('issueSampleList'),

  recCountBadge: document.getElementById('recCountBadge'),
  recommendationsList: document.getElementById('recommendationsList'),

  comparisonBody: document.getElementById('comparisonBody'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn')
};

function scoreColor(score) {
  if (score >= 80) return 'var(--good)';
  if (score >= 55) return 'var(--warn)';
  return 'var(--bad)';
}

function scoreClass(score) {
  if (score >= 80) return 'score-good';
  if (score >= 55) return 'score-warn';
  return 'score-bad';
}

function showStatus(message, type = 'loading') {
  els.statusBanner.textContent = message;
  els.statusBanner.className = `status-banner is-${type}`;
}

function hideStatus() {
  els.statusBanner.className = 'status-banner hidden';
  els.statusBanner.textContent = '';
}

function updateRateLimit({ remaining, limit }) {
  els.rateLimitText.textContent = `API: ${remaining}/${limit}`;
  els.rateLimitBadge.classList.remove('is-low', 'is-empty');
  if (remaining === 0) {
    els.rateLimitBadge.classList.add('is-empty');
  } else if (remaining <= Math.max(10, Math.floor(limit * 0.15))) {
    els.rateLimitBadge.classList.add('is-low');
  }
}

function updateTokenButton() {
  const hasToken = Boolean(getStoredToken());
  els.tokenBtnLabel.textContent = hasToken ? 'Token Active' : 'Add Token';
}

function renderReport(report) {
  state.currentReport = report;

  // Overview
  els.repoLink.textContent = report.fullName;
  els.repoLink.href = report.htmlUrl;
  els.repoVisibility.textContent = report.isPrivate ? 'Private' : 'Public';
  els.demoModeBadge.classList.toggle('hidden', !report.isSample);
  els.repoDescription.textContent = report.description;

  els.metaStars.textContent = formatCompactNumber(report.stars);
  els.metaForks.textContent = formatCompactNumber(report.forks);
  els.metaOpenIssues.textContent = formatCompactNumber(report.openIssuesCount);
  els.metaLicense.textContent = report.license;
  els.metaLanguage.textContent = report.language;
  els.metaLastPush.textContent = formatRelativeDate(report.pushedAt);

  // Gauge
  const offset = GAUGE_CIRCUMFERENCE * (1 - report.overall / 100);
  els.gaugeProgress.style.strokeDashoffset = String(offset);
  els.gaugeProgress.style.stroke = scoreColor(report.overall);
  els.overallScore.textContent = String(report.overall);
  els.overallGrade.textContent = `Grade ${report.grade}`;

  // Pillar summary bars
  setBar(els.summaryReadmeScore, els.summaryReadmeBar, report.readme.score);
  setBar(els.summaryCiScore, els.summaryCiBar, report.ci.score);
  setBar(els.summaryIssueScore, els.summaryIssueBar, report.issues.score);

  // Pillar 1: README
  setScoreBadge(els.readmeScoreBadge, report.readme.score);
  els.readmeWords.textContent = formatCompactNumber(report.readme.wordCount);
  els.readmeSections.textContent = String(report.readme.sectionCount);
  els.readmeCodeBlocks.textContent = String(report.readme.codeBlockCount);

  els.readmeChecklist.innerHTML = '';
  for (const check of report.readme.checks) {
    const li = document.createElement('li');
    li.className = 'check-item';
    li.innerHTML = `
      <span class="check-left">
        <span class="check-icon ${check.passed ? 'check-pass' : 'check-fail'}" aria-hidden="true">${check.passed ? '✓' : '·'}</span>
        <span>${escapeHtml(check.label)}</span>
      </span>
      <span class="check-pts">${check.passed ? `+${check.points}` : `0/${check.points}`}</span>
    `;
    els.readmeChecklist.appendChild(li);
  }

  // Pillar 2: CI
  setScoreBadge(els.ciScoreBadge, report.ci.score);
  els.ciPassRate.textContent = report.ci.passRate !== null ? `${report.ci.passRate}%` : 'N/A';
  els.ciWorkflowCount.textContent = String(report.ci.workflowCount);
  els.ciAvgDuration.textContent = formatDuration(report.ci.avgDurationSec);

  els.ciRunsStrip.innerHTML = '';
  els.ciRunsList.innerHTML = '';
  if (report.ci.recentRuns.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'run-row';
    empty.textContent = 'No GitHub Actions workflow runs found.';
    els.ciRunsList.appendChild(empty);
  } else {
    for (const run of report.ci.recentRuns) {
      const bar = document.createElement('div');
      const cls = run.conclusion === 'success' ? 'is-success' : run.conclusion === 'failure' ? 'is-failure' : 'is-other';
      bar.className = `ci-bar ${cls}`;
      bar.title = `${run.name} (${run.branch}) — ${run.conclusion}`;
      els.ciRunsStrip.appendChild(bar);
    }

    for (const run of report.ci.recentRuns.slice(0, 5)) {
      const li = document.createElement('li');
      li.className = 'run-row';
      const dotCls = run.conclusion === 'success' ? 'dot-good' : run.conclusion === 'failure' ? 'dot-bad' : 'dot-warn';
      li.innerHTML = `
        <span class="row-left">
          <span class="status-dot ${dotCls}" aria-hidden="true"></span>
          <a class="run-title" href="${escapeAttr(run.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(run.name)}</a>
        </span>
        <span class="row-meta">${escapeHtml(run.conclusion)} · ${formatDuration(run.durationSec)}</span>
      `;
      els.ciRunsList.appendChild(li);
    }
  }

  // Pillar 3: Issues
  setScoreBadge(els.issueScoreBadge, report.issues.score);
  els.issueMedianResponse.textContent = formatHours(report.issues.medianResponseHours);
  els.issueMedianClose.textContent = formatHours(report.issues.medianCloseHours);
  els.issueResponseRate.textContent = report.issues.responseRate !== null ? `${report.issues.responseRate}%` : 'N/A';

  els.issueSampleList.innerHTML = '';
  if (report.issues.sampledIssues.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'issue-row';
    empty.textContent = 'No recent non-PR issues found in this repository.';
    els.issueSampleList.appendChild(empty);
  } else {
    for (const issue of report.issues.sampledIssues) {
      const li = document.createElement('li');
      li.className = 'issue-row';
      const dotCls = issue.state === 'closed' ? 'dot-good' : issue.responseHours !== null ? 'dot-warn' : 'dot-bad';
      const respLabel = issue.responseHours !== null ? `resp ${formatHours(issue.responseHours)}` : 'no reply';
      li.innerHTML = `
        <span class="row-left">
          <span class="status-dot ${dotCls}" aria-hidden="true"></span>
          <a class="issue-title" href="${escapeAttr(issue.url)}" target="_blank" rel="noopener noreferrer">#${issue.number} ${escapeHtml(issue.title)}</a>
        </span>
        <span class="row-meta">${respLabel}</span>
      `;
      els.issueSampleList.appendChild(li);
    }
  }

  // Recommendations
  els.recCountBadge.textContent = `${report.recommendations.length} item${report.recommendations.length === 1 ? '' : 's'}`;
  els.recommendationsList.innerHTML = '';
  for (const rec of report.recommendations) {
    const li = document.createElement('li');
    li.className = `rec-item priority-${rec.priority}`;
    li.innerHTML = `
      <div>
        <span class="rec-title">${escapeHtml(rec.title)}</span>
        <span class="rec-detail">${escapeHtml(rec.detail)}</span>
      </div>
      <span class="rec-impact">${escapeHtml(rec.impact)}</span>
    `;
    els.recommendationsList.appendChild(li);
  }

  renderComparisonTable();
}

function setBar(labelEl, barEl, score) {
  labelEl.textContent = `${score}/100`;
  barEl.style.width = `${score}%`;
  barEl.style.backgroundColor = scoreColor(score);
}

function setScoreBadge(el, score) {
  el.textContent = `${score}/100`;
  el.className = `score-pill mono ${scoreClass(score)}`;
}

function upsertHistory(report) {
  const idx = state.history.findIndex((r) => r.fullName.toLowerCase() === report.fullName.toLowerCase());
  if (idx >= 0) {
    state.history[idx] = report;
  } else {
    state.history.unshift(report);
  }
}

function renderComparisonTable() {
  els.comparisonBody.innerHTML = '';
  if (state.history.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td colspan="7" style="color: var(--text-faint);">Analyze repositories above to compare them side-by-side.</td>';
    els.comparisonBody.appendChild(tr);
    return;
  }

  for (const item of state.history) {
    const tr = document.createElement('tr');
    if (state.currentReport?.fullName === item.fullName) {
      tr.classList.add('is-active');
    }
    tr.innerHTML = `
      <td class="mono"><strong>${escapeHtml(item.fullName)}</strong></td>
      <td class="mono">${item.overall}/100</td>
      <td class="mono">${escapeHtml(item.grade)}</td>
      <td class="mono">${item.readme.score}</td>
      <td class="mono">${item.ci.score}</td>
      <td class="mono">${item.issues.score}</td>
      <td class="mono">${formatHours(item.issues.medianResponseHours)}</td>
    `;
    tr.addEventListener('click', () => {
      els.repoInput.value = item.fullName;
      renderReport(item);
    });
    els.comparisonBody.appendChild(tr);
  }
}

async function handleSearch(rawInput, { updateUrl = true } = {}) {
  const target = parseSearchInput(rawInput);
  if (!target) {
    showStatus('Please enter a valid repository (e.g. "vitejs/vite"), username (e.g. "Stucke03"), or GitHub URL.', 'error');
    return;
  }

  if (target.type === 'user') {
    await loadUserRepos(target.username, { updateUrl });
  } else {
    await analyzeRepository(`${target.owner}/${target.repo}`, { updateUrl });
  }
}

async function loadUserRepos(username, { updateUrl = true } = {}) {
  if (state.isLoading) return;
  state.isLoading = true;
  els.analyzeBtn.disabled = true;
  els.analyzeBtnText.textContent = 'Loading...';
  showStatus(`Fetching public repositories for @${username}...`, 'loading');

  try {
    const repos = await fetchUserPublicRepos(username, { onRateLimit: updateRateLimit });
    state.activeUsername = username;
    state.userRepos = repos;
    els.userReposFilter.value = '';
    els.userReposTitle.textContent = `@${username} — Public Repositories (${repos.length})`;
    els.userReposSubtitle.textContent = repos.length > 0
      ? 'Select any repository below to run health diagnostics'
      : 'No public repositories found for this account';
    els.userReposPanel.classList.remove('hidden');
    renderUserReposGrid();
    hideStatus();

    if (updateUrl) {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('repo');
      nextUrl.searchParams.set('user', username);
      window.history.replaceState({}, '', nextUrl.toString());
    }
  } catch (err) {
    const msg = err.status === 404
      ? `GitHub user or organization "${username}" was not found.`
      : (err.message || 'Failed to fetch public repositories.');
    showStatus(msg, err.code === 'RATE_LIMIT' ? 'warn' : 'error');
  } finally {
    state.isLoading = false;
    els.analyzeBtn.disabled = false;
    els.analyzeBtnText.textContent = 'Analyze';
  }
}

function renderUserReposGrid() {
  const query = els.userReposFilter.value.trim().toLowerCase();
  const filtered = state.userRepos.filter((r) => {
    if (!query) return true;
    return (
      r.name.toLowerCase().includes(query) ||
      r.language.toLowerCase().includes(query) ||
      r.description.toLowerCase().includes(query)
    );
  });

  els.userReposGrid.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'pillar-subtitle';
    empty.textContent = state.userRepos.length === 0
      ? 'This user has no public repositories.'
      : 'No repositories match your filter.';
    els.userReposGrid.appendChild(empty);
    return;
  }

  for (const repo of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'user-repo-item';
    if (state.currentReport?.fullName?.toLowerCase() === repo.fullName.toLowerCase()) {
      btn.classList.add('is-selected');
    }
    btn.innerHTML = `
      <div>
        <div class="user-repo-name">${escapeHtml(repo.name)}${repo.fork ? ' · fork' : ''}${repo.archived ? ' · archived' : ''}</div>
        <p class="user-repo-desc">${escapeHtml(repo.description || 'No description')}</p>
      </div>
      <div class="user-repo-meta">
        <span>${escapeHtml(repo.language || 'N/A')}</span>
        <span>★ ${formatCompactNumber(repo.stars)}</span>
        <span>Updated ${formatRelativeDate(repo.updatedAt)}</span>
      </div>
    `;
    btn.addEventListener('click', () => {
      els.repoInput.value = repo.fullName;
      analyzeRepository(repo.fullName);
    });
    els.userReposGrid.appendChild(btn);
  }
}

async function analyzeRepository(rawInput, { updateUrl = true } = {}) {
  const parsed = parseRepoInput(rawInput);
  if (!parsed) {
    showStatus('Please enter a valid repository like "vitejs/vite" or a GitHub URL.', 'error');
    return;
  }

  if (state.isLoading) return;
  state.isLoading = true;
  els.analyzeBtn.disabled = true;
  els.analyzeBtnText.textContent = 'Analyzing...';
  showStatus(`Fetching README, GitHub Actions runs, and issue response telemetry for ${parsed.owner}/${parsed.repo}...`, 'loading');

  try {
    const report = await fetchRepoHealthReport(parsed.owner, parsed.repo, {
      onRateLimit: updateRateLimit
    });
    upsertHistory(report);
    renderReport(report);
    if (!els.userReposPanel.classList.contains('hidden')) {
      renderUserReposGrid();
    }
    hideStatus();

    if (updateUrl) {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('repo', report.fullName);
      window.history.replaceState({}, '', nextUrl.toString());
    }
  } catch (err) {
    showStatus(err.message || 'Failed to fetch repository telemetry.', err.code === 'RATE_LIMIT' ? 'warn' : 'error');
  } finally {
    state.isLoading = false;
    els.analyzeBtn.disabled = false;
    els.analyzeBtnText.textContent = 'Analyze';
  }
}

function buildMarkdownReport(report) {
  return [
    `# Repo Health Report: ${report.fullName}`,
    '',
    `- **Overall Score:** ${report.overall}/100 (Grade ${report.grade})`,
    `- **README Quality:** ${report.readme.score}/100 (${report.readme.wordCount} words, ${report.readme.sectionCount} sections)`,
    `- **CI / Workflows:** ${report.ci.score}/100 (${report.ci.passRate !== null ? `${report.ci.passRate}% pass rate` : 'No runs'})`,
    `- **Issue Response:** ${report.issues.score}/100 (Median response: ${formatHours(report.issues.medianResponseHours)})`,
    '',
    `Generated by [GitHub Repo Health Dashboard](${window.location.origin}${window.location.pathname}?repo=${encodeURIComponent(report.fullName)})`
  ].join('\n');
}

function initTheme() {
  const saved = localStorage.getItem('gh_repo_health_theme');
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('gh_repo_health_theme', theme);
  els.themeIconSun.classList.toggle('hidden', theme === 'dark');
  els.themeIconMoon.classList.toggle('hidden', theme !== 'dark');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(str) {
  return escapeHtml(str);
}

// Event listeners
els.repoForm.addEventListener('submit', (e) => {
  e.preventDefault();
  handleSearch(els.repoInput.value);
});

document.querySelectorAll('.preset-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const repo = chip.getAttribute('data-repo');
    els.repoInput.value = repo;
    handleSearch(repo);
  });
});

els.userReposFilter.addEventListener('input', () => {
  renderUserReposGrid();
});

els.closeUserReposBtn.addEventListener('click', () => {
  els.userReposPanel.classList.add('hidden');
});

els.themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

els.tokenBtn.addEventListener('click', () => {
  els.patInput.value = getStoredToken();
  els.tokenDialog.showModal();
});

els.closeTokenDialog.addEventListener('click', () => {
  els.tokenDialog.close();
});

els.savePatBtn.addEventListener('click', () => {
  setStoredToken(els.patInput.value);
  updateTokenButton();
  els.tokenDialog.close();
  showStatus('Token saved to sessionStorage. Re-run analysis to use the 5,000/hr rate limit.', 'loading');
  setTimeout(hideStatus, 3000);
});

els.clearPatBtn.addEventListener('click', () => {
  setStoredToken('');
  els.patInput.value = '';
  updateTokenButton();
  els.tokenDialog.close();
});

els.exportJsonBtn.addEventListener('click', () => {
  if (!state.currentReport) return;
  const blob = new Blob([JSON.stringify(state.currentReport, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.currentReport.fullName.replace('/', '_')}_health.json`;
  a.click();
  URL.revokeObjectURL(url);
});

els.exportMdBtn.addEventListener('click', async () => {
  if (!state.currentReport) return;
  try {
    await navigator.clipboard.writeText(buildMarkdownReport(state.currentReport));
    els.exportMdBtn.textContent = 'Copied!';
    setTimeout(() => {
      els.exportMdBtn.textContent = 'Copy Markdown Report';
    }, 1800);
  } catch {
    showStatus('Could not copy to clipboard in this browser context.', 'warn');
  }
});

els.shareLinkBtn.addEventListener('click', async () => {
  if (!state.currentReport) return;
  const shareUrl = new URL(window.location.href);
  shareUrl.searchParams.delete('user');
  shareUrl.searchParams.set('repo', state.currentReport.fullName);
  try {
    await navigator.clipboard.writeText(shareUrl.toString());
    els.shareLinkBtn.textContent = 'Link Copied!';
    setTimeout(() => {
      els.shareLinkBtn.textContent = 'Copy Share Link';
    }, 1800);
  } catch {
    showStatus('Could not copy share link.', 'warn');
  }
});

els.clearHistoryBtn.addEventListener('click', () => {
  state.history = state.currentReport ? [state.currentReport] : [];
  renderComparisonTable();
});

// Boot
initTheme();
updateTokenButton();

const params = new URLSearchParams(window.location.search);
const initialRepo = params.get('repo');
const initialUser = params.get('user');
if (initialRepo && parseRepoInput(initialRepo)) {
  els.repoInput.value = initialRepo;
  renderReport(getSampleReport());
  analyzeRepository(initialRepo, { updateUrl: false });
} else if (initialUser && parseSearchInput(initialUser)?.type === 'user') {
  els.repoInput.value = initialUser;
  const sample = getSampleReport();
  upsertHistory(sample);
  renderReport(sample);
  loadUserRepos(initialUser, { updateUrl: false });
} else {
  const sample = getSampleReport();
  els.repoInput.value = sample.fullName;
  upsertHistory(sample);
  renderReport(sample);
}
