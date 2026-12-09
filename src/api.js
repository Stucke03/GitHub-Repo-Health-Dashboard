import { analyzeReadme, analyzeCI, analyzeIssues, computeOverallHealth } from './scoring.js';

const API_BASE = 'https://api.github.com';
const PAT_STORAGE_KEY = 'gh_repo_health_pat';

export function getStoredToken() {
  try {
    return sessionStorage.getItem(PAT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token && token.trim()) {
      sessionStorage.setItem(PAT_STORAGE_KEY, token.trim());
    } else {
      sessionStorage.removeItem(PAT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function decodeBase64Utf8(base64) {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export async function fetchGitHubJson(path, { allow404 = false, onRateLimit } = {}) {
  const token = getStoredToken();
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { headers });

  const remaining = res.headers.get('X-RateLimit-Remaining');
  const limit = res.headers.get('X-RateLimit-Limit');
  const reset = res.headers.get('X-RateLimit-Reset');
  if (remaining !== null && limit !== null && typeof onRateLimit === 'function') {
    onRateLimit({
      remaining: Number(remaining),
      limit: Number(limit),
      reset: reset ? Number(reset) : null
    });
  }

  if (res.status === 404 && allow404) {
    return null;
  }

  if (res.status === 403 && remaining === '0') {
    const resetDate = reset ? new Date(Number(reset) * 1000).toLocaleTimeString() : 'soon';
    const err = new Error(`GitHub API rate limit exceeded. Resets at ${resetDate}. Add an optional Personal Access Token for 5,000 req/hr.`);
    err.code = 'RATE_LIMIT';
    throw err;
  }

  if (!res.ok) {
    let message = `GitHub API error (${res.status})`;
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
    } catch {
      // ignore
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export async function fetchUserPublicRepos(username, { onRateLimit } = {}) {
  const repos = [];
  const maxPages = 3; // Up to 300 public repositories while staying rate-limit friendly

  for (let page = 1; page <= maxPages; page += 1) {
    const batch = await fetchGitHubJson(
      `/users/${encodeURIComponent(username)}/repos?type=public&sort=updated&per_page=100&page=${page}`,
      { onRateLimit }
    );

    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const item of batch) {
      repos.push({
        name: item.name,
        fullName: item.full_name,
        description: item.description || '',
        language: item.language || '',
        stars: item.stargazers_count || 0,
        forks: item.forks_count || 0,
        updatedAt: item.pushed_at || item.updated_at,
        archived: Boolean(item.archived),
        fork: Boolean(item.fork)
      });
    }
    if (batch.length < 100) break;
  }

  return repos;
}

export async function fetchRepoHealthReport(owner, repo, { onRateLimit } = {}) {
  const repoMeta = await fetchGitHubJson(`/repos/${owner}/${repo}`, { onRateLimit });

  const [readmePayload, workflowsPayload, runsPayload, rawIssues] = await Promise.all([
    fetchGitHubJson(`/repos/${owner}/${repo}/readme`, { allow404: true, onRateLimit }),
    fetchGitHubJson(`/repos/${owner}/${repo}/actions/workflows?per_page=20`, { allow404: true, onRateLimit }),
    fetchGitHubJson(`/repos/${owner}/${repo}/actions/runs?per_page=15`, { allow404: true, onRateLimit }),
    fetchGitHubJson(`/repos/${owner}/${repo}/issues?state=all&per_page=25&sort=updated`, { allow404: true, onRateLimit })
  ]);

  let readmeMarkdown = '';
  if (readmePayload?.content) {
    try {
      readmeMarkdown = decodeBase64Utf8(readmePayload.content);
    } catch {
      readmeMarkdown = '';
    }
  }

  // Filter out PRs (GitHub /issues returns both issues and PRs)
  const pureIssues = Array.isArray(rawIssues)
    ? rawIssues.filter((item) => !item.pull_request).slice(0, 6)
    : [];

  // Fetch comments for up to 6 recent issues to compute first-response time
  const issuesWithComments = await Promise.all(
    pureIssues.map(async (issue) => {
      if (issue.comments === 0) {
        return { ...issue, commentsData: [] };
      }
      try {
        const commentsData = await fetchGitHubJson(
          `/repos/${owner}/${repo}/issues/${issue.number}/comments?per_page=5`,
          { allow404: true, onRateLimit }
        );
        return { ...issue, commentsData: Array.isArray(commentsData) ? commentsData : [] };
      } catch {
        return { ...issue, commentsData: [] };
      }
    })
  );

  const readme = analyzeReadme(readmeMarkdown);
  const ci = analyzeCI(workflowsPayload, runsPayload);
  const issues = analyzeIssues(issuesWithComments, repoMeta);
  const overall = computeOverallHealth(readme, ci, issues);

  return {
    fullName: repoMeta.full_name,
    htmlUrl: repoMeta.html_url,
    description: repoMeta.description || 'No description provided.',
    isPrivate: Boolean(repoMeta.private),
    stars: repoMeta.stargazers_count,
    forks: repoMeta.forks_count,
    openIssuesCount: repoMeta.open_issues_count,
    license: repoMeta.license?.spdx_id || repoMeta.license?.name || 'None',
    language: repoMeta.language || 'N/A',
    pushedAt: repoMeta.pushed_at,
    readme,
    ci,
    issues,
    overall: overall.overall,
    grade: overall.grade,
    recommendations: overall.recommendations,
    isSample: false,
    analyzedAt: new Date().toISOString()
  };
}

export function getSampleReport() {
  return {
    fullName: 'vitejs/vite',
    htmlUrl: 'https://github.com/vitejs/vite',
    description: "Next generation frontend tooling. It's fast!",
    isPrivate: false,
    stars: 72400,
    forks: 6700,
    openIssuesCount: 512,
    license: 'MIT',
    language: 'TypeScript',
    pushedAt: new Date(Date.now() - 86400000).toISOString(),
    readme: {
      score: 100,
      wordCount: 420,
      sectionCount: 8,
      codeBlockCount: 3,
      checks: [
        { label: 'README file present', passed: true, points: 15 },
        { label: 'Substantial length (150+ words)', passed: true, points: 15 },
        { label: 'Structured sections (2+ headings)', passed: true, points: 15 },
        { label: 'Installation / Setup instructions', passed: true, points: 15 },
        { label: 'Usage examples or code blocks', passed: true, points: 15 },
        { label: 'Status badges or visual media', passed: true, points: 10 },
        { label: 'Contributing or License mention', passed: true, points: 15 }
      ],
      recommendations: []
    },
    ci: {
      score: 96,
      passRate: 93,
      workflowCount: 6,
      avgDurationSec: 184,
      recentRuns: [
        { id: 1, name: 'CI', branch: 'main', status: 'completed', conclusion: 'success', url: 'https://github.com/vitejs/vite/actions', durationSec: 175 },
        { id: 2, name: 'CI', branch: 'main', status: 'completed', conclusion: 'success', url: 'https://github.com/vitejs/vite/actions', durationSec: 192 },
        { id: 3, name: 'Ecosystem CI', branch: 'main', status: 'completed', conclusion: 'success', url: 'https://github.com/vitejs/vite/actions', durationSec: 210 },
        { id: 4, name: 'CI', branch: 'fix/hmr', status: 'completed', conclusion: 'failure', url: 'https://github.com/vitejs/vite/actions', durationSec: 140 },
        { id: 5, name: 'CI', branch: 'main', status: 'completed', conclusion: 'success', url: 'https://github.com/vitejs/vite/actions', durationSec: 188 }
      ],
      recommendations: []
    },
    issues: {
      score: 92,
      medianResponseHours: 6.4,
      medianCloseHours: 38.5,
      responseRate: 100,
      sampledIssues: [
        { number: 19201, title: 'feat(ssr): improve module runner error stack', state: 'open', url: 'https://github.com/vitejs/vite/issues', responseHours: 3.2 },
        { number: 19198, title: 'fix(css): resolve lightningcss url rewrite', state: 'closed', url: 'https://github.com/vitejs/vite/issues', responseHours: 5.8 },
        { number: 19190, title: 'docs: clarify optimizeDeps.exclude behavior', state: 'closed', url: 'https://github.com/vitejs/vite/issues', responseHours: 11.4 }
      ],
      recommendations: []
    },
    overall: 96,
    grade: 'A+',
    recommendations: [
      {
        priority: 'good',
        title: 'Repository health is in top shape',
        detail: 'Showing cached sample snapshot. Click "Analyze Repo" to fetch live GitHub API telemetry.',
        impact: 'Sample Snapshot'
      }
    ],
    isSample: true,
    analyzedAt: new Date().toISOString()
  };
}
