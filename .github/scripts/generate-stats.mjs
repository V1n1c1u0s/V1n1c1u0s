import fs from "node:fs";
import path from "node:path";

const token = process.env.GITHUB_TOKEN;
if (!token) {
  throw new Error("STATS_TOKEN secret is missing");
}

const login = "V1n1c1u0s";
const timeZone = "America/Recife";
const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
const outDir = path.join(workspace, "assets");
fs.mkdirSync(outDir, { recursive: true });

const escapeXml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const formatShortDate = (isoDate) => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
};

const todayInTz = (tz) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
};

const prevDay = (isoDate) => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) - 86_400_000);
  return dt.toISOString().slice(0, 10);
};

async function graphql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "github-stats-workflow",
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    throw new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`);
  }

  const json = await res.json();
  if (json.errors) {
    throw new Error(JSON.stringify(json.errors));
  }
  return json.data;
}

const baseQuery = `
  query($login: String!) {
    user(login: $login) {
      createdAt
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

const calendarQuery = `
  query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;

const baseData = await graphql(baseQuery, { login });
const u = baseData.user;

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

// Fetch contribution calendars by calendar year from account creation to now
const createdYear = new Date(u.createdAt).getUTCFullYear();
const currentYear = new Date().getUTCFullYear();
const dayMap = new Map();

for (let year = createdYear; year <= currentYear; year++) {
  const from = `${year}-01-01T00:00:00Z`;
  const to =
    year === currentYear
      ? new Date().toISOString()
      : `${year}-12-31T23:59:59Z`;

  const calData = await graphql(calendarQuery, { login, from, to });
  const cal = calData.user.contributionsCollection.contributionCalendar;

  console.log(
    `[stats] ${year}: total=${cal.totalContributions} weeks=${cal.weeks.length}`
  );

  for (const week of cal.weeks) {
    for (const day of week.contributionDays) {
      const prev = dayMap.get(day.date) ?? 0;
      if (day.contributionCount > prev) {
        dayMap.set(day.date, day.contributionCount);
      }
    }
  }
}

const days = [...dayMap.entries()]
  .map(([date, contributionCount]) => ({ date, contributionCount }))
  .sort((a, b) => a.date.localeCompare(b.date));

const totalContributions = days.reduce(
  (sum, d) => sum + d.contributionCount,
  0
);

const today = todayInTz(timeZone);

// Longest streak across full history
let longestLen = 0;
let longestStart = null;
let longestEnd = null;
let runLen = 0;
let runStart = null;
let prevDate = null;

for (const d of days) {
  if (d.contributionCount > 0) {
    if (prevDate && prevDay(d.date) === prevDate) {
      runLen += 1;
    } else {
      runLen = 1;
      runStart = d.date;
    }
    prevDate = d.date;
    if (runLen >= longestLen) {
      longestLen = runLen;
      longestStart = runStart;
      longestEnd = d.date;
    }
  } else {
    runLen = 0;
    runStart = null;
    prevDate = null;
  }
}

// Current streak (allows today to be 0 if yesterday had contributions)
let currentLen = 0;
let currentStart = null;
let currentEnd = null;
let cursor = (dayMap.get(today) ?? 0) > 0 ? today : prevDay(today);

if ((dayMap.get(cursor) ?? 0) > 0) {
  currentEnd = cursor;
  while ((dayMap.get(cursor) ?? 0) > 0) {
    currentLen += 1;
    currentStart = cursor;
    cursor = prevDay(cursor);
  }
}

const createdDate = u.createdAt.slice(0, 10);
const totalContribLabel = `${formatShortDate(createdDate)} - Present`;
const currentRangeLabel =
  currentLen > 0
    ? currentStart === currentEnd
      ? formatShortDate(currentStart)
      : `${formatShortDate(currentStart)} - ${formatShortDate(currentEnd)}`
    : formatShortDate(today);
const longestRangeLabel =
  longestLen > 0
    ? longestStart === longestEnd
      ? formatShortDate(longestStart)
      : `${formatShortDate(longestStart)} - ${formatShortDate(longestEnd)}`
    : "N/A";

const streakSvg = `<svg width="680" height="195" viewBox="0 0 680 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="0.5" y="0.5" width="679" height="194" rx="4.5" fill="#0d1117" stroke="#00f0ff"/>
  <line x1="226" y1="28" x2="226" y2="167" stroke="#1f2937"/>
  <line x1="453" y1="28" x2="453" y2="167" stroke="#1f2937"/>

  <g text-anchor="middle" font-family="Segoe UI, Ubuntu, Sans-Serif">
    <text x="113" y="84" fill="#ffffff" font-size="30" font-weight="700">${totalContributions}</text>
    <text x="113" y="122" fill="#00f0ff" font-size="14" font-weight="700">Total Contributions</text>
    <text x="113" y="152" fill="#8b949e" font-size="12">${escapeXml(totalContribLabel)}</text>

    <circle cx="340" cy="76" r="34" stroke="#00f0ff" stroke-width="5" fill="none"/>
    <text x="340" y="86" fill="#ffffff" font-size="28" font-weight="700">${currentLen}</text>
    <text x="340" y="136" fill="#00f0ff" font-size="14" font-weight="700">Current Streak</text>
    <text x="340" y="158" fill="#8b949e" font-size="12">${escapeXml(currentRangeLabel)}</text>

    <text x="566" y="84" fill="#ffffff" font-size="30" font-weight="700">${longestLen}</text>
    <text x="566" y="122" fill="#00f0ff" font-size="14" font-weight="700">Longest Streak</text>
    <text x="566" y="152" fill="#8b949e" font-size="12">${escapeXml(longestRangeLabel)}</text>
  </g>
</svg>`;

fs.writeFileSync(path.join(outDir, "stats.svg"), statsSvg);
fs.writeFileSync(path.join(outDir, "top-langs.svg"), langsSvg);
fs.writeFileSync(path.join(outDir, "streak.svg"), streakSvg);
