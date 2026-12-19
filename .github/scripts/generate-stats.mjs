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

const panelShell = (w, h) => `
  <rect width="${w}" height="${h}" rx="10" fill="#0d1117"/>
  <rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="9.25" stroke="#1f2937" stroke-width="1.5"/>`;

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

const totalStars = u.repositories.nodes.reduce((sum, r) => sum + r.stargazerCount, 0);
const totalCommits =
  u.contributionsCollection.totalCommitContributions +
  u.contributionsCollection.restrictedContributionsCount;
const totalPRs = u.pullRequests.totalCount;
const totalIssues = u.issues.totalCount;
const totalRepos = u.repositories.totalCount;

// 1. stats.svg (460x240) — SYS_STATS with smooth corner-faded lime top edge
const statsSvg = `<svg width="460" height="240" viewBox="0 0 460 240" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="stats-cap-grad" x1="0" y1="0" x2="460" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#00ff41" stop-opacity="0"/>
      <stop offset="12%" stop-color="#00ff41" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="#00ff41" stop-opacity="1"/>
      <stop offset="88%" stop-color="#00ff41" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#00ff41" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="stats-cap-vfade" x1="0" y1="0" x2="0" y2="18" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <mask id="stats-cap-mask">
      <rect x="0" y="0" width="460" height="18" fill="url(#stats-cap-vfade)"/>
    </mask>
  </defs>
  ${panelShell(460, 240)}
  <rect x="1" y="1" width="458" height="4" rx="3" fill="url(#stats-cap-grad)" mask="url(#stats-cap-mask)"/>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">
    <circle cx="28" cy="30" r="4" fill="#00ff41"/>
    <text x="40" y="34" fill="#e6edf3" font-size="12" font-weight="700" letter-spacing="1.2">SYS_STATS <tspan fill="#5c6b7a">// ${escapeXml(login.toUpperCase())}</tspan></text>
    <text x="436" y="34" text-anchor="end" fill="#00f0ff" font-size="10.5" font-weight="700" letter-spacing="1">GRAPHQL·OK</text>

    <!-- Top row -->
    <rect x="20" y="58" width="204" height="76" rx="6" fill="#0f1620" stroke="#1e2a38"/>
    <text x="34" y="81" fill="#8b949e" font-size="10" letter-spacing="1.1">TOTAL STARS</text>
    <text x="34" y="118" fill="#00f0ff" font-size="26" font-weight="700">${totalStars}</text>

    <rect x="236" y="58" width="204" height="76" rx="6" fill="#0f1620" stroke="#1e2a38"/>
    <text x="250" y="81" fill="#8b949e" font-size="10" letter-spacing="1.1">COMMITS (1Y)</text>
    <text x="250" y="118" fill="#00ff41" font-size="26" font-weight="700">${totalCommits}</text>

    <!-- Bottom row -->
    <rect x="20" y="144" width="131" height="74" rx="6" fill="#0f1620" stroke="#1e2a38"/>
    <text x="32" y="166" fill="#8b949e" font-size="9.5" letter-spacing="0.9">PULL REQ</text>
    <text x="32" y="201" fill="#e6edf3" font-size="22" font-weight="700">${totalPRs}</text>

    <rect x="164" y="144" width="132" height="74" rx="6" fill="#0f1620" stroke="#1e2a38"/>
    <text x="176" y="166" fill="#8b949e" font-size="9.5" letter-spacing="0.9">ISSUES</text>
    <text x="176" y="201" fill="#e6edf3" font-size="22" font-weight="700">${totalIssues}</text>

    <rect x="309" y="144" width="131" height="74" rx="6" fill="#0f1620" stroke="#1e2a38"/>
    <text x="321" y="166" fill="#8b949e" font-size="9.5" letter-spacing="0.9">OWNED REPOS</text>
    <text x="321" y="201" fill="#00f0ff" font-size="22" font-weight="700">${totalRepos}</text>
  </g>
</svg>`;


// 2. top-langs.svg (460x240) — LANG_MATRIX
const langMap = new Map();
for (const repo of u.repositories.nodes) {
  for (const edge of repo.languages.edges) {
    const prev = langMap.get(edge.node.name) || {
      size: 0,
      color: edge.node.color || "#00f0ff",
    };
    langMap.set(edge.node.name, { size: prev.size + edge.size, color: prev.color });
  }
}

const top = [...langMap.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 6);
const totalSize = top.reduce((s, [, v]) => s + v.size, 0) || 1;

let offset = 0;
const barWidth = 420;
const gap = 4;
const usableWidth = barWidth - gap * Math.max(0, top.length - 1);
const bars = top
  .map(([, v]) => {
    const w = Math.max(6, (v.size / totalSize) * usableWidth);
    const rect = `<rect x="${offset.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="12" rx="4" fill="${escapeXml(v.color)}" />`;
    offset += w + gap;
    return rect;
  })
  .join("");

const langRows = top
  .map(([name, v], i) => {
    const pct = ((v.size / totalSize) * 100).toFixed(1);
    const col = i % 2 === 0 ? 20 : 242;
    const row = 116 + Math.floor(i / 2) * 38;
    return `
    <circle cx="${col + 6}" cy="${row - 4}" r="4.5" fill="${escapeXml(v.color)}" />
    <text x="${col + 20}" y="${row}" fill="#e6edf3" font-size="12.5">${escapeXml(name)}</text>
    <text x="${col + 198}" y="${row}" text-anchor="end" fill="#00f0ff" font-size="12.5" font-weight="700">${pct}%</text>`;
  })
  .join("");

// 2. top-langs.svg (460x240) — LANG_MATRIX with smooth corner-faded cyan top edge
const langsSvg = `<svg width="460" height="240" viewBox="0 0 460 240" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="langs-cap-grad" x1="0" y1="0" x2="460" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#00f0ff" stop-opacity="0"/>
      <stop offset="12%" stop-color="#00f0ff" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="#00f0ff" stop-opacity="1"/>
      <stop offset="88%" stop-color="#00f0ff" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#00f0ff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="langs-cap-vfade" x1="0" y1="0" x2="0" y2="18" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <mask id="langs-cap-mask">
      <rect x="0" y="0" width="460" height="18" fill="url(#langs-cap-vfade)"/>
    </mask>
  </defs>
  ${panelShell(460, 240)}
  <rect x="1" y="1" width="458" height="4" rx="3" fill="url(#langs-cap-grad)" mask="url(#langs-cap-mask)"/>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">
    <circle cx="28" cy="30" r="4" fill="#00f0ff"/>
    <text x="40" y="34" fill="#e6edf3" font-size="12" font-weight="700" letter-spacing="1.2">LANG_MATRIX <tspan fill="#5c6b7a">// TOP ${top.length}</tspan></text>
    <text x="436" y="34" text-anchor="end" fill="#8b949e" font-size="10.5" letter-spacing="1">BYTE_SHARE</text>

    <g transform="translate(20, 66)">${bars}</g>
    ${langRows}
  </g>
</svg>`;

const createdYear = new Date(u.createdAt).getUTCFullYear();
const currentYear = new Date().getUTCFullYear();
const dayMap = new Map();

for (let year = createdYear; year <= currentYear; year++) {
  const from = `${year}-01-01T00:00:00Z`;
  const to = year === currentYear ? new Date().toISOString() : `${year}-12-31T23:59:59Z`;
  const calData = await graphql(calendarQuery, { login, from, to });
  const cal = calData.user.contributionsCollection.contributionCalendar;
  console.log(`[stats] ${year}: total=${cal.totalContributions} weeks=${cal.weeks.length}`);
  for (const week of cal.weeks) {
    for (const day of week.contributionDays) {
      const prev = dayMap.get(day.date) ?? 0;
      if (day.contributionCount > prev) dayMap.set(day.date, day.contributionCount);
    }
  }
}

const days = [...dayMap.entries()]
  .map(([date, contributionCount]) => ({ date, contributionCount }))
  .sort((a, b) => a.date.localeCompare(b.date));
const totalContributions = days.reduce((sum, d) => sum + d.contributionCount, 0);
const today = todayInTz(timeZone);

let longestLen = 0, longestStart = null, longestEnd = null, runLen = 0, runStart = null, prevDate = null;
for (const d of days) {
  if (d.contributionCount > 0) {
    if (prevDate && prevDay(d.date) === prevDate) runLen += 1;
    else { runLen = 1; runStart = d.date; }
    prevDate = d.date;
    if (runLen >= longestLen) { longestLen = runLen; longestStart = runStart; longestEnd = d.date; }
  } else { runLen = 0; runStart = null; prevDate = null; }
}

let currentLen = 0, currentStart = null, currentEnd = null;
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
      ? `${formatShortDate(currentStart)} · ${timeZone}`
      : `${formatShortDate(currentStart)} - ${formatShortDate(currentEnd)}`
    : `${formatShortDate(today)} · ${timeZone}`;
const longestRangeLabel =
  longestLen > 0
    ? longestStart === longestEnd
      ? formatShortDate(longestStart)
      : `${formatShortDate(longestStart)} - ${formatShortDate(longestEnd)}`
    : "N/A";

const radius = 42;
const circumference = 2 * Math.PI * radius;
const ratio = currentLen > 0 ? Math.max(0.18, Math.min(1, currentLen / 14)) : 0;
const arcLen = (circumference * ratio).toFixed(1);
const gapLen = (circumference - Number(arcLen)).toFixed(1);

// 3. streak.svg (940x195) — no duplicate [04] banner
const streakSvg = `<svg width="940" height="195" viewBox="0 0 940 195" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${panelShell(940, 195)}
  <line x1="313" y1="32" x2="313" y2="163" stroke="#1f2937"/>
  <line x1="627" y1="32" x2="627" y2="163" stroke="#1f2937"/>
  <g text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">
    <text x="156" y="54" fill="#8b949e" font-size="11.5" letter-spacing="1.4">TOTAL CONTRIBUTIONS</text>
    <text x="156" y="108" fill="#e6edf3" font-size="38" font-weight="700">${totalContributions}</text>
    <text x="156" y="156" fill="#00f0ff" font-size="12">${escapeXml(totalContribLabel)}</text>

    <circle cx="470" cy="88" r="${radius}" stroke="#1f2937" stroke-width="7" fill="none"/>
    <circle cx="470" cy="88" r="${radius}" stroke="#00ff41" stroke-width="7" stroke-dasharray="${arcLen} ${gapLen}" stroke-linecap="round" fill="none" transform="rotate(-90 470 88)"/>
    <text x="470" y="99" fill="#00ff41" font-size="28" font-weight="700">${currentLen}</text>
    <text x="470" y="152" fill="#e6edf3" font-size="11.5" font-weight="700" letter-spacing="1.4">CURRENT STREAK</text>
    <text x="470" y="172" fill="#8b949e" font-size="11">${escapeXml(currentRangeLabel)}</text>

    <text x="783" y="54" fill="#8b949e" font-size="11.5" letter-spacing="1.4">LONGEST STREAK</text>
    <text x="783" y="108" fill="#e6edf3" font-size="38" font-weight="700">${longestLen}</text>
    <text x="783" y="156" fill="#00ff41" font-size="12">${escapeXml(longestRangeLabel)}</text>
  </g>
</svg>`;

fs.writeFileSync(path.join(outDir, "stats.svg"), statsSvg);
fs.writeFileSync(path.join(outDir, "top-langs.svg"), langsSvg);
fs.writeFileSync(path.join(outDir, "streak.svg"), streakSvg);
