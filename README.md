# GitHub Repo Health Dashboard

[![Deploy to GitHub Pages](https://github.com/Stucke03/GitHub-Repo-Health-Dashboard/actions/workflows/pages.yml/badge.svg)](https://github.com/Stucke03/GitHub-Repo-Health-Dashboard/actions/workflows/pages.yml)

Pull live GitHub REST API stats to score public repositories across **README quality**, **CI workflow status**, and **issue response time**.

**Live Demo:** https://stucke03.github.io/GitHub-Repo-Health-Dashboard/

## Features

- **README Quality (35%)**: Evaluates presence, word count, section headings, installation instructions, usage examples/code blocks, badges/media, and license/contributing documentation.
- **CI / Workflow Status (35%)**: Inspects active GitHub Actions workflows, recent run pass rate, latest build conclusion, and average run duration.
- **Issue Response Time (30%)**: Measures median time-to-first-response, median close time, and response rate across recent non-PR issues.
- **Actionable Recommendations**: Highlights specific, prioritized improvements with estimated score impact.
- **Side-by-Side Comparison & Export**: Compare multiple repositories in a session table, share direct `?repo=owner/repo` links, or export JSON / Markdown reports.
- **Optional PAT Support**: Works out of the box with unauthenticated requests (60/hr) or accepts an optional Personal Access Token in `sessionStorage` for 5,000/hr.

## Getting Started

This is a zero-build static web application using ES Modules, HTML5, and Vanilla CSS.

```bash
git clone https://github.com/Stucke03/GitHub-Repo-Health-Dashboard.git
cd GitHub-Repo-Health-Dashboard
npx serve .
```

Then open the local URL in your browser and enter any `owner/repo` (e.g. `vitejs/vite`).

## License

MIT
