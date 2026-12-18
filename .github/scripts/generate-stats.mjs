import fs from "node:fs";
import path from "node:path";

const token = process.env.GITHUB_TOKEN;
if (!token) {
  throw new Error("STATS_TOKEN secret is missing");
}

const login = "V1n1c1u0s";
const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
const outDir = path.join(workspace, "assets");
fs.mkdirSync(outDir, { recursive: true });

const escapeXml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const query = `
  query($login: String!) {
    user(login: $login) {
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
      }
      repositories(
        first: 100
        ownerAffiliations: OWNER
        isFork: false
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        totalCount
        nodes {
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node { name color }
            }
          }
        }
      }
    }
  }
`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Authorization: `bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": "github-stats-workflow",
  },
  body: JSON.stringify({ query, variables: { login } }),
});

if (!res.ok) {
  throw new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`);
}

const json = await res.json();
if (json.errors) {
  throw new Error(JSON.stringify(json.errors));
}

const u = json.data.user;
const totalStars = u.repositories.nodes.reduce(
  (sum, r) => sum + r.stargazerCount,
  0
);
const totalCommits =
  u.contributionsCollection.totalCommitContributions +
  u.contributionsCollection.restrictedContributionsCount;
const totalPRs = u.pullRequests.totalCount;
const totalIssues = u.issues.totalCount;
const totalRepos = u.repositories.totalCount;

const statsSvg = `<svg width="450" height="195" viewBox="0 0 450 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="0.5" y="0.5" width="449" height="194" rx="4.5" fill="#0d1117" stroke="#00f0ff"/>
  <text x="25" y="36" fill="#00f0ff" font-family="Segoe UI, Ubuntu, Sans-Serif" font-size="18" font-weight="700">${escapeXml(login)}&apos;s GitHub Stats</text>
  <g font-family="Segoe UI, Ubuntu, Sans-Serif" font-size="14" font-weight="600" fill="#c9d1d9">
    <text x="25" y="72">Total Stars Earned:</text><text x="245" y="72" fill="#00ff41">${totalStars}</text>
    <text x="25" y="99">Total Commits (last yr):</text><text x="245" y="99" fill="#00ff41">${totalCommits}</text>
    <text x="25" y="126">Total PRs:</text><text x="245" y="126" fill="#00ff41">${totalPRs}</text>
    <text x="25" y="153">Total Issues:</text><text x="245" y="153" fill="#00ff41">${totalIssues}</text>
    <text x="25" y="180">Owned Repos:</text><text x="245" y="180" fill="#00ff41">${totalRepos}</text>
  </g>
</svg>`;

const langMap = new Map();
for (const repo of u.repositories.nodes) {
  for (const edge of repo.languages.edges) {
    const prev = langMap.get(edge.node.name) || {
      size: 0,
      color: edge.node.color || "#00f0ff",
    };
    langMap.set(edge.node.name, {
      size: prev.size + edge.size,
      color: prev.color,
    });
  }
}

const top = [...langMap.entries()]
  .sort((a, b) => b[1].size - a[1].size)
  .slice(0, 6);
const totalSize = top.reduce((s, [, v]) => s + v.size, 0) || 1;

let offset = 0;
const barWidth = 300;
const bars = top
  .map(([, v]) => {
    const w = (v.size / totalSize) * barWidth;
    const rect = `<rect x="${offset.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="8" fill="${escapeXml(v.color)}" />`;
    offset += w;
    return rect;
  })
  .join("");

const labels = top
  .map(([name, v], i) => {
    const pct = ((v.size / totalSize) * 100).toFixed(1);
    const col = i % 2 === 0 ? 25 : 185;
    const row = 95 + Math.floor(i / 2) * 24;
    return `
    <circle cx="${col}" cy="${row - 4}" r="5" fill="${escapeXml(v.color)}" />
    <text x="${col + 12}" y="${row}" fill="#c9d1d9" font-family="Segoe UI, Ubuntu, Sans-Serif" font-size="12">${escapeXml(name)} ${pct}%</text>`;
  })
  .join("");

const langsSvg = `<svg width="350" height="195" viewBox="0 0 350 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="0.5" y="0.5" width="349" height="194" rx="4.5" fill="#0d1117" stroke="#00f0ff"/>
  <text x="25" y="36" fill="#00f0ff" font-family="Segoe UI, Ubuntu, Sans-Serif" font-size="18" font-weight="700">Most Used Languages</text>
  <g transform="translate(25, 56)">${bars}</g>
  ${labels}
</svg>`;

fs.writeFileSync(path.join(outDir, "stats.svg"), statsSvg);
fs.writeFileSync(path.join(outDir, "top-langs.svg"), langsSvg);
