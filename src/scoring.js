/**
 * Pure scoring and formatting logic for GitHub Repo Health Dashboard.
 * Three pillars:
 *   1. README Quality (35%)
 *   2. CI / Workflow Status (35%)
 *   3. Issue Response Time (30%)
 */

export function parseRepoInput(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;

  // Match full github.com URL
  const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/.*)?$/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }

  // Match owner/repo
  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return { owner: slugMatch[1], repo: slugMatch[2] };
  }

  return null;
}

export function parseSearchInput(raw) {
  const repoTarget = parseRepoInput(raw);
  if (repoTarget) {
    return { type: 'repo', ...repoTarget };
  }

  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^@/, '').replace(/\/+$/, '');
  if (!trimmed) return null;

  // Match github.com/<username>
  const userUrlMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]+)$/i);
  if (userUrlMatch) {
    return { type: 'user', username: userUrlMatch[1] };
  }

  // Match bare GitHub username / org name
  const userMatch = trimmed.match(/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/);
  if (userMatch) {
    return { type: 'user', username: trimmed };
  }

  return null;
}

export function analyzeReadme(markdown) {
  if (!markdown || !markdown.trim()) {
    return {
      score: 0,
      wordCount: 0,
      sectionCount: 0,
      codeBlockCount: 0,
      checks: [
        { label: 'README file present', passed: false, points: 15 },
        { label: 'Substantial length (150+ words)', passed: false, points: 15 },
        { label: 'Structured sections (2+ headings)', passed: false, points: 15 },
        { label: 'Installation / Setup instructions', passed: false, points: 15 },
        { label: 'Usage examples or code blocks', passed: false, points: 15 },
        { label: 'Status badges or visual media', passed: false, points: 10 },
        { label: 'Contributing or License section', passed: false, points: 15 }
      ],
      recommendations: [
        {
          priority: 'high',
          title: 'Add a README.md with setup and usage instructions',
          detail: 'No README was found. Adding overview, installation, and usage examples immediately improves onboarding.',
          impact: '+60–85 README pts'
        }
      ]
    };
  }

  const text = markdown;
  const words = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>\[\]()!|-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = words.length;

  const headingMatches = text.match(/^#{1,6}\s+.+/gm) || [];
  const sectionCount = headingMatches.length;

  const codeFenceMatches = text.match(/```[\s\S]*?```/g) || [];
  const codeBlockCount = codeFenceMatches.length;

  const hasInstall = /(install|setup|getting started|quick start|prerequisites|npm i|pip install|cargo install|brew install)/i.test(text);
  const hasUsage = /(usage|example|how to use|api|demo|live)/i.test(text) || codeBlockCount >= 1;
  const hasBadgesOrMedia = /(!\[.*?\]\(.*?\)|<img\s+|shields\.io|github\.com\/.*\/badge\.svg)/i.test(text);
  const hasCommunity = /(licen[cs]e|contribut|code of conduct|changelog|mit|apache|gpl)/i.test(text);

  const checks = [
    { label: 'README file present', passed: true, points: 15 },
    { label: 'Substantial length (150+ words)', passed: wordCount >= 150, points: 15 },
    { label: 'Structured sections (2+ headings)', passed: sectionCount >= 2, points: 15 },
    { label: 'Installation / Setup instructions', passed: hasInstall, points: 15 },
    { label: 'Usage examples or code blocks', passed: hasUsage, points: 15 },
    { label: 'Status badges or visual media', passed: hasBadgesOrMedia, points: 10 },
    { label: 'Contributing or License mention', passed: hasCommunity, points: 15 }
  ];

  const score = checks.reduce((sum, c) => sum + (c.passed ? c.points : 0), 0);

  const recommendations = [];
  if (wordCount < 150) {
    recommendations.push({
      priority: 'med',
      title: 'Expand README documentation',
      detail: `Current README is ${wordCount} words. Aim for 150+ words explaining project purpose, architecture, and key features.`,
      impact: '+15 README pts'
    });
  }
  if (!hasInstall) {
    recommendations.push({
      priority: 'high',
      title: 'Add an Installation / Getting Started section',
      detail: 'Include step-by-step setup commands or prerequisites so new contributors can run the project locally.',
      impact: '+15 README pts'
    });
  }
  if (!hasUsage) {
    recommendations.push({
      priority: 'med',
      title: 'Include usage examples or fenced code blocks',
      detail: 'Show concrete examples or CLI/API snippets demonstrating how the project works.',
      impact: '+15 README pts'
    });
  }
  if (!hasBadgesOrMedia) {
    recommendations.push({
      priority: 'low',
      title: 'Add status badges or screenshots',
      detail: 'CI status badges or a UI screenshot help visitors evaluate project health at a glance.',
      impact: '+10 README pts'
    });
  }
  if (!hasCommunity) {
    recommendations.push({
      priority: 'low',
      title: 'Document License & Contributing guidelines',
      detail: 'Mention the license and how others can open issues or submit pull requests.',
      impact: '+15 README pts'
    });
  }

  return {
    score,
    wordCount,
    sectionCount,
    codeBlockCount,
    checks,
    recommendations
  };
}

export function analyzeCI(workflowsData, runsData) {
  const workflows = Array.isArray(workflowsData?.workflows) ? workflowsData.workflows : [];
  const activeWorkflows = workflows.filter((w) => w.state === 'active').length;
  const runs = Array.isArray(runsData?.workflow_runs) ? runsData.workflow_runs : [];

  if (workflows.length === 0 && runs.length === 0) {
    return {
      score: 25,
      passRate: null,
      workflowCount: 0,
      avgDurationSec: null,
      recentRuns: [],
      recommendations: [
        {
          priority: 'high',
          title: 'Set up GitHub Actions CI workflows',
          detail: 'No GitHub Actions workflows were detected. Adding automated linting, tests, or build checks boosts CI health.',
          impact: '+50–75 CI pts'
        }
      ]
    };
  }

  const completed = runs.filter((r) => r.status === 'completed' && r.conclusion !== 'skipped');
  const passed = completed.filter((r) => r.conclusion === 'success');
  const passRate = completed.length > 0 ? Math.round((passed.length / completed.length) * 100) : null;

  // Compute durations for completed runs
  const durations = completed
    .map((r) => {
      const start = Date.parse(r.run_started_at || r.created_at);
      const end = Date.parse(r.updated_at);
      return Number.isFinite(start) && Number.isFinite(end) && end >= start ? (end - start) / 1000 : null;
    })
    .filter((d) => d !== null);

  const avgDurationSec = durations.length > 0
    ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
    : null;

  // Score calculation:
  // - Has active workflows: 20 pts
  // - Pass rate: up to 60 pts
  // - Latest run is success: 20 pts (or 10 if in_progress)
  let score = 0;
  if (activeWorkflows > 0 || runs.length > 0) score += 20;
  if (passRate !== null) {
    score += Math.round((passRate / 100) * 60);
  } else if (runs.length > 0) {
    score += 30;
  }

  const latest = runs[0];
  if (latest) {
    if (latest.conclusion === 'success') score += 20;
    else if (latest.status === 'in_progress' || latest.status === 'queued') score += 10;
  }

  score = Math.max(0, Math.min(100, score));

  const recentRuns = runs.slice(0, 14).map((r) => {
    const start = Date.parse(r.run_started_at || r.created_at);
    const end = Date.parse(r.updated_at);
    const durationSec = Number.isFinite(start) && Number.isFinite(end) && end >= start ? Math.round((end - start) / 1000) : null;
    return {
      id: r.id,
      name: r.name || 'Workflow',
      branch: r.head_branch || 'main',
      status: r.status,
      conclusion: r.conclusion || r.status,
      url: r.html_url,
      createdAt: r.created_at,
      durationSec
    };
  });

  const recommendations = [];
  if (latest && latest.conclusion === 'failure') {
    recommendations.push({
      priority: 'high',
      title: `Fix failing CI workflow "${latest.name || 'Workflow'}"`,
      detail: `The most recent run on branch "${latest.head_branch || 'main'}" failed. Resolving it restores +20 CI points.`,
      impact: '+20 CI pts'
    });
  }
  if (passRate !== null && passRate < 80) {
    recommendations.push({
      priority: 'med',
      title: 'Improve CI pass rate above 80%',
      detail: `Recent workflow pass rate is ${passRate}%. Flaky tests or broken main-branch commits reduce reliability.`,
      impact: `+${Math.round(((85 - passRate) / 100) * 60)} CI pts`
    });
  }

  return {
    score,
    passRate,
    workflowCount: activeWorkflows || workflows.length,
    avgDurationSec,
    recentRuns,
    recommendations
  };
}

export function analyzeIssues(issuesWithComments, repoMeta) {
  const issues = Array.isArray(issuesWithComments) ? issuesWithComments : [];

  if (issues.length === 0) {
    const recentlyPushed = repoMeta?.pushed_at && (Date.now() - Date.parse(repoMeta.pushed_at)) < 90 * 86400 * 1000;
    const baseScore = recentlyPushed ? 80 : 60;
    return {
      score: baseScore,
      medianResponseHours: null,
      medianCloseHours: null,
      responseRate: null,
      sampledIssues: [],
      recommendations: []
    };
  }

  const responseHoursList = [];
  const closeHoursList = [];
  let respondedCount = 0;

  const sampledIssues = issues.map((issue) => {
    const createdMs = Date.parse(issue.created_at);
    const comments = Array.isArray(issue.commentsData) ? issue.commentsData : [];
    const authorLogin = issue.user?.login;

    // First comment by someone other than the issue author (or any comment if bot/maintainer)
    const firstExternalComment = comments.find((c) => c.user?.login !== authorLogin) || comments[0] || null;

    let responseHours = null;
    if (firstExternalComment) {
      const respMs = Date.parse(firstExternalComment.created_at);
      if (Number.isFinite(createdMs) && Number.isFinite(respMs) && respMs >= createdMs) {
        responseHours = (respMs - createdMs) / 3600000;
        responseHoursList.push(responseHours);
        respondedCount += 1;
      }
    } else if (issue.state === 'closed' && issue.closed_at) {
      // Closed without comments (e.g. fixed by commit) counts as responded at close time
      const closedMs = Date.parse(issue.closed_at);
      if (Number.isFinite(createdMs) && Number.isFinite(closedMs) && closedMs >= createdMs) {
        responseHours = (closedMs - createdMs) / 3600000;
        responseHoursList.push(responseHours);
        respondedCount += 1;
      }
    }

    if (issue.state === 'closed' && issue.closed_at) {
      const closedMs = Date.parse(issue.closed_at);
      if (Number.isFinite(createdMs) && Number.isFinite(closedMs) && closedMs >= createdMs) {
        closeHoursList.push((closedMs - createdMs) / 3600000);
      }
    }

    return {
      number: issue.number,
      title: issue.title,
      state: issue.state,
      url: issue.html_url,
      responseHours,
      createdAt: issue.created_at
    };
  });

  const medianResponseHours = median(responseHoursList);
  const medianCloseHours = median(closeHoursList);
  const responseRate = Math.round((respondedCount / issues.length) * 100);

  // Score calculation:
  // - Response rate: up to 50 pts
  // - Median response speed: up to 50 pts
  //   <= 12h: 50 pts, <= 24h: 45, <= 72h: 38, <= 168h (7d): 26, <= 336h (14d): 15, >14d: 8
  let speedScore = 10;
  if (medianResponseHours !== null) {
    if (medianResponseHours <= 12) speedScore = 50;
    else if (medianResponseHours <= 24) speedScore = 45;
    else if (medianResponseHours <= 72) speedScore = 38;
    else if (medianResponseHours <= 168) speedScore = 26;
    else if (medianResponseHours <= 336) speedScore = 15;
    else speedScore = 8;
  } else if (responseRate === 0) {
    speedScore = 0;
  }

  const rateScore = Math.round((responseRate / 100) * 50);
  const score = Math.max(0, Math.min(100, rateScore + speedScore));

  const recommendations = [];
  const unanswered = issues.length - respondedCount;
  if (unanswered > 0) {
    recommendations.push({
      priority: unanswered >= 3 ? 'high' : 'med',
      title: `Triage ${unanswered} unanswered recent issue${unanswered > 1 ? 's' : ''}`,
      detail: `${unanswered} of ${issues.length} sampled issues have no response yet. A quick acknowledgment improves maintainer responsiveness.`,
      impact: `+${Math.min(25, unanswered * 6)} Issue pts`
    });
  }
  if (medianResponseHours !== null && medianResponseHours > 72) {
    recommendations.push({
      priority: 'med',
      title: 'Reduce median first-response time under 72 hours',
      detail: `Current median first response is ${formatHours(medianResponseHours)}. Issue templates or auto-triage labels can speed up initial replies.`,
      impact: '+12–20 Issue pts'
    });
  }

  return {
    score,
    medianResponseHours,
    medianCloseHours,
    responseRate,
    sampledIssues: sampledIssues.slice(0, 6),
    recommendations
  };
}

export function computeOverallHealth(readme, ci, issues) {
  const overall = Math.round(
    readme.score * 0.35 +
    ci.score * 0.35 +
    issues.score * 0.30
  );

  let grade = 'F';
  if (overall >= 93) grade = 'A+';
  else if (overall >= 85) grade = 'A';
  else if (overall >= 75) grade = 'B';
  else if (overall >= 65) grade = 'C';
  else if (overall >= 50) grade = 'D';

  const recommendations = [
    ...readme.recommendations,
    ...ci.recommendations,
    ...issues.recommendations
  ];

  const priorityRank = { high: 0, med: 1, low: 2 };
  recommendations.sort((a, b) => (priorityRank[a.priority] ?? 3) - (priorityRank[b.priority] ?? 3));

  if (recommendations.length === 0) {
    recommendations.push({
      priority: 'good',
      title: 'Repository health is in top shape',
      detail: 'README documentation, CI workflow reliability, and issue response velocity all meet high open-source standards.',
      impact: 'All checks strong'
    });
  }

  return { overall, grade, recommendations };
}

function median(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function formatCompactNumber(num) {
  if (num === null || num === undefined) return '—';
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function formatHours(hours) {
  if (hours === null || hours === undefined) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 24) return `${hours.toFixed(1)}h`;
  const days = hours / 24;
  return `${days.toFixed(1)}d`;
}

export function formatRelativeDate(isoDate) {
  if (!isoDate) return '—';
  const ms = Date.parse(isoDate);
  if (!Number.isFinite(ms)) return '—';
  const diffDays = Math.floor((Date.now() - ms) / 86400000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return '1d ago';
  if (diffDays < 30) return `${diffDays}d ago`;
  const months = Math.floor(diffDays / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}
