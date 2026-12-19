import fs from "node:fs";
import path from "node:path";

const token = process.env.STATS_TOKEN || process.env.GITHUB_TOKEN;
if (!token) {
  throw new Error("STATS_TOKEN or GITHUB_TOKEN secret is missing");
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

const hudFrame = (w, h, title, rightLabel = "") => `
  <rect width="${w}" height="${h}" rx="8" fill="#0d1117"/>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="7.5" stroke="#1f2937"/>
  <path d="M 0.5 20 L 0.5 8 Q 0.5 0.5 8 0.5 L 20 0.5" stroke="#00f0ff" stroke-width="1.5" fill="none"/>
  <path d="M ${w - 0.5} ${h - 20} L ${w - 0.5} ${h - 8} Q ${w - 0.5} ${h - 0.5} ${w - 8} ${h - 0.5} L ${w - 20} ${h - 0.5}" stroke="#00ff41" stroke-width="1.5" fill="none"/>
  <rect x="1" y="1" width="${w - 2}" height="32" rx="7" fill="#091821"/>
  <line x1="0" y1="33" x2="${w}" y2="33" stroke="#1f2937"/>
  <text x="18" y="21" fill="#00f0ff" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="12" font-weight="700" letter-spacing="1.2">${escapeXml(title)}</text>
  ${
    rightLabel
      ? `<text x="${w - 18}" y="21" text-anchor="end" fill="#00ff41" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="10.5" letter-spacing="1">${escapeXml(rightLabel)}</text>`
      : ""
  }`;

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

// 1. stats.svg (450x195)
const statsSvg = `<svg width="450" height="195" viewBox="0 0 450 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${hudFrame(450, 195, "GITHUB_STATS", "LIVE // 12H")}
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="13">
    <text x="22" y="64" fill="#8b949e">Total Stars Earned:</text><text x="428" y="64" text-anchor="end" fill="#00ff41" font-weight="700">${totalStars}</text>
    <text x="22" y="92" fill="#8b949e">Total Commits (last yr):</text><text x="428" y="92" text-anchor="end" fill="#00ff41" font-weight="700">${totalCommits}</text>
    <text x="22" y="120" fill="#8b949e">Total PRs:</text><text x="428" y="120" text-anchor="end" fill="#00ff41" font-weight="700">${totalPRs}</text>
    <text x="22" y="148" fill="#8b949e">Total Issues:</text><text x="428" y="148" text-anchor="end" fill="#00ff41" font-weight="700">${totalIssues}</text>
    <text x="22" y="176" fill="#8b949e">Owned Repos:</text><text x="428" y="176" text-anchor="end" fill="#00ff41" font-weight="700">${totalRepos}</text>
  </g>
</svg>`;

// 2. top-langs.svg (450x195 — matched to stats.svg)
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
const barWidth = 406;
const bars = top
  .map(([, v]) => {
    const w = (v.size / totalSize) * barWidth;
    const rect = `<rect x="${offset.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="10" fill="${escapeXml(v.color)}" />`;
    offset += w;
    return rect;
  })
  .join("");

const labels = top
  .map(([name, v], i) => {
    const pct = ((v.size / totalSize) * 100).toFixed(1);
    const col = i % 2 === 0 ? 22 : 232;
    const row = 104 + Math.floor(i / 2) * 28;
    return `
    <circle cx="${col + 4}" cy="${row - 4}" r="4.5" fill="${escapeXml(v.color)}" />
    <text x="${col + 15}" y="${row}" fill="#e6edf3" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="11.5">${escapeXml(name)} <tspan fill="#8b949e">${pct}%</tspan></text>`;
  })
  .join("");

const langsSvg = `<svg width="450" height="195" viewBox="0 0 450 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${hudFrame(450, 195, "TOP_LANGUAGES", "BYTES")}
  <g transform="translate(22, 56)">
    <rect x="0" y="0" width="${barWidth}" height="10" rx="5" fill="#161b22"/>
    ${bars}
  </g>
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

const radius = 34;
const circumference = 2 * Math.PI * radius;
const streakTargetDays = 30;
const ratio =
  currentLen > 0
    ? Math.max(0.18, Math.min(1, currentLen / streakTargetDays))
    : 0;
const arcLen = (circumference * ratio).toFixed(1);
const gapLen = (circumference - Number(arcLen)).toFixed(1);

// 3. streak.svg (680x195)
const streakSvg = `<svg width="680" height="195" viewBox="0 0 680 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${hudFrame(680, 195, "[04] NETWORK_TELEMETRY // STREAK", "ALL_TIME")}
  <line x1="226" y1="52" x2="226" y2="174" stroke="#1f2937" stroke-dasharray="4 4"/>
  <line x1="453" y1="52" x2="453" y2="174" stroke="#1f2937" stroke-dasharray="4 4"/>

  <g text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">
    <text x="113" y="94" fill="#e6edf3" font-size="30" font-weight="700">${totalContributions}</text>
    <text x="113" y="130" fill="#00f0ff" font-size="12.5" font-weight="700" letter-spacing="0.8">TOTAL CONTRIBUTIONS</text>
    <text x="113" y="156" fill="#8b949e" font-size="11">${escapeXml(totalContribLabel)}</text>

    <circle cx="340" cy="88" r="${radius}" stroke="#1f2937" stroke-width="5" fill="#111923"/>
    <circle cx="340" cy="88" r="${radius}" stroke="#00f0ff" stroke-width="4" stroke-dasharray="${arcLen} ${gapLen}" stroke-linecap="round" fill="none" transform="rotate(-90 340 88)"/>
    <text x="340" y="97" fill="#00ff41" font-size="26" font-weight="700">${currentLen}</text>
    <text x="340" y="142" fill="#00f0ff" font-size="12.5" font-weight="700" letter-spacing="0.8">CURRENT STREAK</text>
    <text x="340" y="164" fill="#8b949e" font-size="11">${escapeXml(currentRangeLabel)}</text>

    <text x="566" y="94" fill="#e6edf3" font-size="30" font-weight="700">${longestLen}</text>
    <text x="566" y="130" fill="#00f0ff" font-size="12.5" font-weight="700" letter-spacing="0.8">LONGEST STREAK</text>
    <text x="566" y="156" fill="#8b949e" font-size="11">${escapeXml(longestRangeLabel)}</text>
  </g>
</svg>`;

fs.writeFileSync(path.join(outDir, "stats.svg"), statsSvg);
fs.writeFileSync(path.join(outDir, "top-langs.svg"), langsSvg);
fs.writeFileSync(path.join(outDir, "streak.svg"), streakSvg);
