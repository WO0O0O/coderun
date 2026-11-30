// Renders the generated part of the deploy set: static text pages, due lesson pages, sitemap.xml and llms.txt. Pure: returns [path, text] pairs.
import { ORIGIN, SITE_NAME, STATIC, FAQ_INTRO, LESSONS, buildDay, checkLessons, staticProblems } from './site-content.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const OG = ORIGIN + '/og-image.png';

const NAV = '<nav aria-label="Site"><a href="/">Play</a> <a href="/how-to-play/">How to play</a> <a href="/sql-lessons/">SQL lessons</a> <a href="/about/">About</a> <a href="/faq/">FAQ</a> <a href="/privacy.html">Privacy</a></nav>';

function page({ path, title, desc, h1, body, jsonld }) {
  const url = ORIGIN + path;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="color-scheme" content="dark">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:image" content="${OG}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${OG}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/page.css">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>\n` : ''}</head>
<body>
<main>
${NAV}
<h1>${esc(h1)}</h1>
${body}
<a class="back" href="/">Play today's cases</a>
</main>
</body>
</html>
`;
}

const article = (path, title, desc, type = 'Article') => ({
  '@context': 'https://schema.org', '@type': type, headline: title, description: desc, url: ORIGIN + path, mainEntityOfPage: ORIGIN + path,
  image: OG, inLanguage: 'en',
  author: { '@type': 'Organization', name: SITE_NAME, url: ORIGIN + '/' },
  publisher: { '@type': 'Organization', name: SITE_NAME, url: ORIGIN + '/' },
});

// opts: { launchIso, pool, now, lessons, reserve }. Throws if a lesson is dated before the last use of its concept, or teaches a concept of an unscheduled reserve case.
export function renderSite({ launchIso, pool, now, lessons = LESSONS, staticPages = STATIC, reserve = [] }) {
  const sp = staticProblems(staticPages, FAQ_INTRO);
  if (sp.length) throw new Error('refusing to build: ' + sp.join('; '));
  // A pool without any case (a test fixture) cannot vouch for any lesson date, so no lesson is published from it.
  if (!(pool || []).some((p) => p.cases && p.cases.length)) lessons = [];
  const problems = checkLessons(lessons, pool, reserve);
  if (problems.length) throw new Error('refusing to build: lesson problems: ' + problems.join('; '));
  const bd = buildDay(now, launchIso);
  const due = lessons.filter((l) => l.day < bd);
  const out = [];
  const urls = ['/', '/how-to-play/', '/about/', '/faq/'];
  const add = (path, p) => { out.push([path.slice(1) + 'index.html', page({ path, ...p })]); };

  const hp = staticPages['how-to-play'];
  add('/how-to-play/', { ...hp, jsonld: article('/how-to-play/', hp.title, hp.desc) });
  const ab = staticPages.about;
  add('/about/', { ...ab, jsonld: article('/about/', ab.title, ab.desc, 'AboutPage') });
  const fq = staticPages.faq;
  add('/faq/', {
    ...fq,
    body: FAQ_INTRO + fq.qa.map(([q, a]) => `<h2>${esc(q)}</h2>\n<p>${esc(a)}</p>`).join('\n'),
    jsonld: article('/faq/', fq.title, fq.desc), // no FAQPage markup: Google retired the FAQ rich result in 2026 (see research/seo-geo-audit.md)
  });
  urls.push('/privacy.html');

  if (due.length) {
    const items = due.map((l) => `<li><a href="/sql-lessons/${l.slug}/">${esc(l.title)}</a>: ${esc(l.summary)}</li>`).join('\n');
    add('/sql-lessons/', {
      title: 'SQL lessons from the QUIPU daily game', desc: 'Short SQL lessons with worked examples on small tables: ranking, dates, NULL traps and joins. Each explains an idea from a finished QUIPU day.',
      h1: 'SQL lessons', body: `<p>One idea per page, each with a definition, a worked example on a small table and a link to the official documentation. Lessons appear after the game day that uses the idea is over, so they never give away today's cases.</p>\n<ul>\n${items}\n</ul>`,
      jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'SQL lessons', url: ORIGIN + '/sql-lessons/' },
    });
    urls.push('/sql-lessons/');
    for (const l of due) {
      const path = `/sql-lessons/${l.slug}/`;
      add(path, { title: l.title, desc: l.summary, h1: l.title, body: l.body + `\n<p>Practice it: <a href="/">play today's QUIPU cases</a>, or read the other <a href="/sql-lessons/">SQL lessons</a>.</p>`, jsonld: article(path, l.title, l.summary, 'TechArticle') });
      urls.push(path);
    }
  }

  out.push(['sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${ORIGIN}${u}</loc></url>`).join('\n')}\n</urlset>\n`]);

  const L = (u, t, d) => `- [${t}](${ORIGIN}${u}): ${d}`;
  const llms = [
    '# QUIPU', '',
    '> QUIPU is a free daily SQL game for data analysts, data scientists and data engineers. Each day has two cases, an easier one and a harder one, in two kinds: WRITE a query or READ one and give its result. It runs a real SQLite engine in the browser, needs no account, and every case is verified on two SQLite builds.', '',
    'QUIPU is a game and practice tool, not a course. All data in it is made up.', '',
    '## Pages', '',
    L('/', 'Play today', 'the cases of the day (needs JavaScript)'),
    L('/how-to-play/', 'How to play', 'rules, READ and WRITE cases, scoring, streaks'),
    L('/about/', 'About', 'what a quipu is, who the game is for, how cases are checked'),
    L('/faq/', 'FAQ', 'short answers on cost, accounts, SQL dialect, judging'),
    L('/privacy.html', 'Privacy', 'what is stored in the browser and what is not'),
  ];
  if (due.length) llms.push('', '## SQL lessons', '', L('/sql-lessons/', 'All lessons', 'index'), ...due.map((l) => L(`/sql-lessons/${l.slug}/`, l.title, l.summary)));
  out.push(['llms.txt', llms.join('\n') + '\n']);
  return out;
}
