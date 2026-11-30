// Content and guard for the crawlable static pages (how to play, about, faq, SQL lessons). Pure data and pure functions, no I/O.
//
// PUBLISHING RULE for lessons (enforced by checkLessons here, by tools/make-dist.mjs at build time and by test/seo.test.mjs):
//   A lesson carries `day` = the LAST puzzle day whose cases use any of its `concepts` tags (tags as written in data/puzzles.json).
//   It is built into dist only when lesson.day < the build day, where the build day is counted on the calendar of UTC-12 (the last place on
//   earth to reach a new date). So a lesson goes live only after the day it could spoil is over everywhere, and a future day can never ship early.
//   To add a lesson: write it below with the right `day`; the build refuses a lesson dated earlier than the last use of its concept.
//   The site is static, so a lesson appears at the first deploy after its day: redeploy daily (or on a schedule) for new pages to go live.
//   No dates are written into any page (the launch date lives in js/model.js only).

export const ORIGIN = 'https://quipu.wo0.dev';
export const SITE_NAME = 'QUIPU';
export const TAGLINE = 'Steal the right rows. Two cases a day.';
export const HOME_TITLE = 'QUIPU: the daily SQL game for data analysts';
export const HOME_DESC = 'Steal the right rows. Two cases a day. A free daily SQL game for data analysts and engineers: read and write real queries in your browser.';

const MS = 86400000;
// Build day number: whole days from the launch date to the calendar date it is at UTC-12 right now (the last timezone to reach a new date).
export function buildDay(now, launchIso) {
  const [y, m, d] = launchIso.split('-').map(Number);
  const t = new Date(now.getTime() - 12 * 3600e3);
  return Math.floor(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) / MS) - Math.floor(Date.UTC(y, m - 1, d) / MS);
}

// Concept tag -> what in a lesson's text reveals that concept. A backstop for the declared `concepts`: the build fails when the prose names a
// concept whose last use in the pool is not over yet, whether or not the lesson declared it. Keywords are a judgment aid, not proof: tag the
// lesson by what it TEACHES, and extend this map when a new case tag appears. A concept used only on past days is fair game (the archive
// replays past days); only unplayed days can be spoiled.
export const CONCEPT_KEYWORDS = {
  'integer-division': /integer[- ]division|dividing two integers|\/\s*\d+\.0\b|\*\s*1\.0\s*\/|AS REAL/i,
  coalesce: /\bcoalesce\b/i,
  'row-number': /row_number|row number/i,
  'not-exists': /not exists/i,
  'anti-join': /anti-?join/i,
  ties: /\btie[sd]?\b|tie-?break/i,
  cte: /\bCTE\b|\bWITH\s+\w+\s+AS\b/i,
  frame: /\bROWS BETWEEN\b|\bframe clause\b/i,
  'running-total': /running (total|sum|tab)/i,
  'percent-of-total': /percent of total|share of the total/i,
  sessionization: /sessioni[sz]/i,
  lag: /\bLAG\(/i,
  cohort: /\bcohort/i,
  'fan-out': /fan-?out/i,
  'not-in': /\bNOT IN\b/i,
  rank: /\bRANK\b/i,
  'dense-rank': /dense_rank/i,
  'last-value': /last_value|first_value/i,
  ntile: /\bNTILE\b/i,
  'gaps-and-islands': /gaps?[- ]and[- ]islands?/i,
  'set-operations': /\bINTERSECT\b|\bEXCEPT\b/i,
  intersect: /\bINTERSECT\b/i,
  except: /\bEXCEPT\b/i,
  'conditional-aggregation': /conditional aggregat/i,
  julianday: /julianday/i,
  null: /\bNULL\b|IS NOT NULL|IS NULL/i, // NULL logic is used on days 1, 3, 4 and 7
  dates: /strftime|\bBETWEEN\b|[Mm]onth-end|[Ee]nd date|[Ee]xclusive end|[Ii]nclusive end/, // case-sensitive on purpose: the English word "between" is not the operator // range ends (day 2) and month buckets (day 5); plain day differences are the julianday tag
};

// Static pages are permanent and must not describe a specific trap or technique that an unplayed day uses. These tags and phrases are banned
// there (broad topic words such as joins, NULL, window functions are fine). The build runs this over every static page.
const STATIC_BANNED_TAGS = ['anti-join', 'not-exists', 'running-total', 'sessionization', 'cohort', 'percent-of-total', 'frame', 'lag', 'ties', 'fan-out', 'not-in', 'row-number', 'coalesce', 'integer-division', 'rank', 'dense-rank'];
const STATIC_TRAPS = /returns nothing|drops the last day|doubles a total|skips a place/i;
export function staticProblems(pages, faqIntro = '') {
  const out = [];
  for (const [name, p] of Object.entries(pages)) {
    const text = [p.title, p.desc, p.h1, p.body, ...(p.qa || []).flat(), name === 'faq' ? faqIntro : ''].join('\n');
    for (const k of STATIC_BANNED_TAGS) if (CONCEPT_KEYWORDS[k].test(text)) out.push('static page ' + name + ' names ' + k + ' (a specific technique; keep static pages generic)');
    const m = text.match(STATIC_TRAPS);
    if (m) out.push('static page ' + name + ' describes a specific trap: "' + m[0] + '"');
  }
  return out;
}
export const conceptsMentioned = (l) => Object.entries(CONCEPT_KEYWORDS).filter(([, re]) => re.test([l.title, l.summary, l.body].join('\n'))).map(([k]) => k);

// Problems (strings) with a lesson list against the puzzle pool; [] when fine.
// reserve: authored cases that are NOT scheduled on any day yet ([{ id, concepts }], tools/reserve-concepts.json). They will be played later, so a lesson that
// teaches one of their concepts cannot ship until a pool day uses that concept (then it is dated by that day like any other).
export function checkLessons(lessons, pool, reserve = []) {
  const out = [], seen = new Set();
  const held = new Map(); // concept tag -> id of a reserve case that uses it
  for (const r of reserve || []) for (const k of r.concepts || []) if (!held.has(k)) held.set(k, r.id);
  const lastUse = new Map(); // concept tag -> last day it appears in any case
  for (const p of pool || []) for (const c of p.cases || []) for (const k of c.concepts || []) lastUse.set(k, Math.max(lastUse.has(k) ? lastUse.get(k) : -Infinity, p.day));
  for (const l of lessons) {
    if (seen.has(l.slug)) out.push('duplicate slug ' + l.slug);
    seen.add(l.slug);
    if (!/^[a-z0-9-]+$/.test(l.slug)) out.push('bad slug ' + l.slug);
    if (!Number.isInteger(l.day)) out.push('lesson ' + l.slug + ' has no integer day');
    if (!l.concepts || !l.concepts.length) out.push('lesson ' + l.slug + ' names no concept');
    for (const k of l.concepts || []) {
      if (held.has(k) && !lastUse.has(k)) { out.push('lesson ' + l.slug + ': concept ' + k + ' is used only by the unscheduled reserve case ' + held.get(k)); continue; }
      if (held.has(k)) out.push('lesson ' + l.slug + ': concept ' + k + ' is also used by the unscheduled reserve case ' + held.get(k) + ', so it cannot ship yet');
      if (!lastUse.has(k)) out.push('lesson ' + l.slug + ': unknown concept tag ' + k);
      else if (l.day < lastUse.get(k)) out.push('lesson ' + l.slug + ': concept ' + k + ' is used on day ' + lastUse.get(k) + ' but the lesson is dated day ' + l.day);
    }
    for (const k of conceptsMentioned(l)) { // what the prose teaches, whatever was declared
      if (held.has(k) && !(l.concepts || []).includes(k)) out.push('lesson ' + l.slug + ': the text names ' + k + ', used by the unscheduled reserve case ' + held.get(k));
      if (!(l.concepts || []).includes(k)) out.push('lesson ' + l.slug + ': the text names concept ' + k + ' but the lesson does not list it');
      if (lastUse.has(k) && l.day < lastUse.get(k)) out.push('lesson ' + l.slug + ': the text names ' + k + ', used on day ' + lastUse.get(k) + ' but the lesson is dated day ' + l.day);
    }
  }
  return out;
}

// ---------- small HTML helpers used by the lesson bodies ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const T = (caption, head, rows) => `<table><caption>${esc(caption)}</caption><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c === null ? 'NULL' : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const SQL = (s) => `<pre><code>${esc(s)}</code></pre>`;
const SRC = (href, text) => `<a href="${href}" rel="noopener">${esc(text)}</a>`;
const Q = (text, href, from) => `<blockquote><p>${esc(text)}</p><p>From ${SRC(href, from)}.</p></blockquote>`;

const WIN = 'https://www.sqlite.org/windowfunctions.html';
const DATE = 'https://www.sqlite.org/lang_datefunc.html';
const EXPR = 'https://www.sqlite.org/lang_expr.html';
const SEL = 'https://www.sqlite.org/lang_select.html';

export const LESSONS = [
  {
    slug: 'rank-vs-dense-rank', day: 15, concepts: ['rank', 'dense-rank', 'row-number', 'ties', 'cte'], // ROW_NUMBER is used on days 4, 6 and 13, ties on 3, 7 and 8, CTE on 2, 4, 8, 9, 13 and 15 (S17 day map, then the honest tags of days 13 and 15)
    title: 'RANK vs DENSE_RANK vs ROW_NUMBER in SQL',
    summary: 'RANK leaves gaps after a tie, DENSE_RANK does not, ROW_NUMBER never ties. A worked example on a small table, and which one to use for the Nth place.',
    body: `<p><strong>RANK</strong> and <strong>DENSE_RANK</strong> are SQL window functions that number rows in a sorted order and give tied rows the same number. They differ in what happens after a tie: RANK skips numbers, DENSE_RANK does not. <strong>ROW_NUMBER</strong> never gives two rows the same number.</p>
${Q('The row_number() of the first peer in each group - the rank of the current row with gaps.', WIN, 'the SQLite window functions page, on rank()')}
${Q("The number of the current row's peer group within its partition - the rank of the current row without gaps.", WIN, 'the same page, on dense_rank()')}
<h2>Worked example</h2>
${T('scores', ['player', 'pts'], [['ana', 90], ['ben', 85], ['cy', 85], ['dee', 70], ['eli', 60]])}
${SQL(`SELECT player, pts,
       RANK()       OVER (ORDER BY pts DESC) AS rnk,
       DENSE_RANK() OVER (ORDER BY pts DESC) AS dense
FROM scores;`)}
${T('result', ['player', 'pts', 'rnk', 'dense'], [['ana', 90, 1, 1], ['ben', 85, 2, 2], ['cy', 85, 2, 2], ['dee', 70, 4, 3], ['eli', 60, 5, 4]])}
<p>Ben and Cy tie, so both are 2. RANK then jumps to 4 for Dee, because two rows already hold places 2 and 3. DENSE_RANK continues at 3. ROW_NUMBER would give 1, 2, 3, 4, 5 and split the tie arbitrarily unless you add a tie-break to the ORDER BY.</p>
<h2>Which one for "the third place"?</h2>
<p>Filter on DENSE_RANK when you want the Nth distinct value: <code>dense = 3</code> returns Dee. Filter on RANK and <code>rnk = 3</code> returns no rows at all in this table, because no row has rank 3. Use RANK when the gaps are the point (sports tables: two joint seconds, then fourth). Use ROW_NUMBER when you need exactly one row per group, such as the latest row per customer.</p>
<p>Window functions are available in SQLite from version 3.25.0 (2018-09-15), and in PostgreSQL, MySQL 8, SQL Server and others with the same names. You cannot filter on a window function in the same SELECT's WHERE, so wrap the query in a subquery or a CTE and filter outside.</p>`,
  },
  {
    slug: 'days-between-dates-sqlite', day: -1, concepts: ['julianday', 'days-between'],
    title: 'How to count days between two dates in SQLite',
    summary: 'Use julianday(b) - julianday(a). Subtracting date strings gives 0, and timediff() is not a day count. A worked example with a nights-stayed table.',
    body: `<p>To count the days between two dates in SQLite, subtract their Julian day numbers: <code>julianday(end) - julianday(start)</code>. SQLite has no date type, so dates are text such as <code>2026-03-04</code>, and plain subtraction does not do what it looks like.</p>
${Q('The julianday() function returns the Julian day - the fractional number of days since noon in Greenwich on November 24, 4714 B.C.', DATE, 'the SQLite date and time functions page')}
<h2>Worked example</h2>
${T('stays', ['guest', 'check_in', 'check_out'], [['ada', '2026-03-01', '2026-03-04'], ['ben', '2026-03-10', '2026-03-11'], ['cy', '2026-02-27', '2026-03-02']])}
${SQL(`SELECT guest,
       CAST(julianday(check_out) - julianday(check_in) AS INTEGER) AS nights
FROM stays;`)}
${T('result', ['guest', 'nights'], [['ada', 3], ['ben', 1], ['cy', 3]])}
<p>Cy's stay crosses the end of February (28 days in 2026), and the answer is still right, because julianday() counts real calendar days.</p>
<h2>Three traps</h2>
<ul>
<li><strong>Subtracting the strings.</strong> <code>check_out - check_in</code> turns each text into the number at its start (2026), so the result is 0 for every row.</li>
<li><strong>Times of day.</strong> Without the CAST the result is a decimal, such as 3.0 for these rows and 3.5 for 3 days and 12 hours. CAST to INTEGER cuts off the fraction (whole days); use <code>ROUND()</code> when you want the nearest day.</li>
<li><strong>timediff().</strong> The SQLite documentation recommends the difference of two julianday() calls for a precise count and warns that timediff() is a human-readable span, not a day count: it returns the same <code>-0000-01-00</code> for a 28-day and a 31-day month.</li>
</ul>
<p>Other databases use other names (<code>DATEDIFF</code> in SQL Server and MySQL, plain date subtraction in PostgreSQL). The idea is the same: convert both ends to one numeric scale, then subtract. The reference is the ${SRC(DATE, 'SQLite date and time functions page')}.</p>`,
  },
  {
    slug: 'sql-alias-and-computed-columns', day: 7, concepts: ['alias', 'arithmetic', 'integer-division', 'coalesce', 'null'], // integer division is used on day 7, COALESCE on days 2 and 6 (S17 day map)
    title: 'SQL column aliases and computed columns, with NULL traps',
    summary: 'Compute a total with qty * price AS total, name it with AS, and avoid the two classic traps: NULL arithmetic and integer division. Worked example.',
    body: `<p>A <strong>computed column</strong> is an expression in the SELECT list, such as <code>qty * price</code>. An <strong>alias</strong> (<code>AS total</code>) gives that column a name, which matters because the name is what a report, a chart or an automatic checker reads.</p>
<h2>Worked example</h2>
${T('tickets', ['id', 'buyer', 'qty', 'price'], [[1, 'ada', 3, 10], [2, 'ben', 1, 25], [3, 'cy', 2, null]])}
${SQL(`SELECT buyer,
       qty * price AS total
FROM tickets;`)}
${T('result', ['buyer', 'total'], [['ada', 30], ['ben', 25], ['cy', null]])}
<p>Without <code>AS total</code> the column would be named after the expression text, <code>qty * price</code>. Always alias a computed column when something downstream depends on its name.</p>
<h2>Trap 1: NULL spreads</h2>
${Q('All operators generally evaluate to NULL when any operand is NULL, with specific exceptions as stated below.', EXPR, 'the SQLite expression syntax page')}
<p>Cy has no price, so the total is NULL, not 0. If a missing price should count as zero, say so: <code>qty * COALESCE(price, 0) AS total</code>. If it should be flagged, leave it NULL and filter it on purpose.</p>
<h2>Trap 2: integer division</h2>
<p>In SQLite, dividing two integers gives an integer: <code>7 / 2</code> is 3. For a rate or an average, make one side a decimal: <code>7 * 1.0 / 2</code> is 3.5.</p>
<h2>Trap 3: the alias is not available everywhere</h2>
<p>SQLite lets you use an alias in WHERE and ORDER BY, but standard SQL and PostgreSQL only allow it in ORDER BY. For portable code, repeat the expression in WHERE, or compute it in a subquery first. The full SELECT grammar is in the ${SRC(SEL, 'SQLite SELECT documentation')}.</p>`,
  },
  {
    slug: 'not-in-with-null', day: 6, concepts: ['not-in', 'not-exists', 'anti-join', 'null'], // NOT EXISTS and anti-joins are used on days 1 and 3, NULL logic on days 1, 3, 4 and 6 (S17 day map)
    title: 'Why NOT IN returns no rows when the list has a NULL',
    summary: 'If the subquery behind NOT IN contains a single NULL, the whole condition is never true and you get zero rows. Worked example and two fixes.',
    body: `<p><code>x NOT IN (subquery)</code> returns <strong>no rows at all</strong> if the subquery returns even one NULL. This is the single most common reason an "everyone who is not on the list" query comes back empty.</p>
${Q('All operators generally evaluate to NULL when any operand is NULL, with specific exceptions as stated below.', EXPR, 'the SQLite expression syntax page, section "Operators, and Parse-Affecting Attributes"')}
<p>NOT IN is no exception: when the value is not found and the list contains a NULL, the result is NULL, not true (the same page, section "The IN and NOT IN operators", has the full table). A WHERE clause only keeps rows where the condition is true.</p>
<h2>Worked example</h2>
${T('members', ['name'], [['ada'], ['ben'], ['cy'], ['dee']])}
${T('banned', ['name'], [['ben'], [null]])}
${SQL(`SELECT name FROM members
WHERE name NOT IN (SELECT name FROM banned);`)}
<p>Result: no rows. For Ada the engine asks "is Ada different from Ben and different from NULL?" The second answer is "unknown", so the whole test is unknown, and unknown is not true.</p>
<h2>Two fixes</h2>
${SQL(`-- 1. Remove the NULLs from the list
SELECT name FROM members
WHERE name NOT IN (SELECT name FROM banned WHERE name IS NOT NULL);

-- 2. Use NOT EXISTS, which compares row by row and ignores NULL keys
SELECT m.name FROM members m
WHERE NOT EXISTS (SELECT 1 FROM banned b WHERE b.name = m.name);`)}
${T('both return', ['name'], [['ada'], ['cy'], ['dee']])}
<p>Prefer NOT EXISTS for anti-joins: it is correct when the key can be NULL and the optimizer handles it well. The same trap exists in PostgreSQL, MySQL and SQL Server, because it comes from three-valued logic in the SQL standard, not from one engine.</p>`,
  },
  {
    slug: 'fan-out-joins', day: 6, concepts: ['fan-out', 'coalesce'], // fan-out is used on days 0 and 2, COALESCE on days 2 and 6 (S17 day map)
    title: 'Fan-out joins: why SUM doubles after a JOIN',
    summary: 'Joining two child tables to one parent multiplies rows, so SUM and COUNT overcount. Worked example with shops, sales and staff, and the fix.',
    body: `<p>A <strong>fan-out</strong> happens when you join a table to two others that both have many rows per parent row. Every pair of child rows is combined, so each value is repeated, and <code>SUM</code> and <code>COUNT</code> over the repeated rows are too big. It is the usual cause of "my totals are exactly double".</p>
<h2>Worked example</h2>
${T('shops', ['id', 'name'], [[1, 'north'], [2, 'south']])}
${T('sales', ['shop_id', 'amount'], [[1, 100], [1, 50], [2, 80]])}
${T('staff', ['shop_id', 'person'], [[1, 'ana'], [1, 'bo'], [2, 'cy']])}
${SQL(`SELECT s.name, SUM(sa.amount) AS total
FROM shops s
JOIN sales sa ON sa.shop_id = s.id
JOIN staff st ON st.shop_id = s.id
GROUP BY s.name;`)}
${T('wrong result', ['name', 'total'], [['north', 300], ['south', 80]])}
<p>North really sold 150. It has 2 sales rows and 2 staff rows, so the join produces 2 x 2 = 4 rows (100, 100, 50, 50) and the sum is 300. South has one of each, so it looks fine. That is why the bug survives a quick check.</p>
<h2>Fix: aggregate each child to one row per parent first</h2>
${SQL(`SELECT s.name, sa.total, st.people
FROM shops s
LEFT JOIN (SELECT shop_id, SUM(amount) AS total FROM sales GROUP BY shop_id) sa ON sa.shop_id = s.id
LEFT JOIN (SELECT shop_id, COUNT(*) AS people FROM staff GROUP BY shop_id) st ON st.shop_id = s.id;`)}
${T('right result', ['name', 'total', 'people'], [['north', 150, 2], ['south', 80, 1]])}
<p>A join combines every matching row on the left with every matching row on the right; see section 2.1, "Determination of input data (FROM clause processing)", in the ${SRC(SEL, 'SQLite SELECT documentation')}. Rule of thumb: before you SUM or COUNT across a join, check that the join keeps one row per thing you are summing. A quick test is to compare <code>COUNT(*)</code> before and after the join. Use LEFT JOIN with <code>COALESCE(total, 0)</code> when a parent may have no children.</p>`,
  },
];

// ---------- static pages: [slug, title, description, body] ----------
export const STATIC = {
  'how-to-play': {
    title: 'How to play QUIPU, the daily SQL game',
    desc: 'Two SQL cases a day, one easier and one harder. Write a query or read one and give the answer. Run as often as you like, submit once, share a spoiler-free score.',
    h1: 'How to play QUIPU',
    body: `<p>QUIPU is a free daily SQL game. Every day brings <strong>two cases</strong>, an easier one and a harder one. Some earlier days in the archive have five. Each case gives you a small made-up dataset and a question. You answer with SQL, and the page checks your answer the moment you submit it.</p>
<h2>The two kinds of case</h2>
<ul>
<li><strong>WRITE.</strong> You get a question and the tables. Type a query in the editor. Press Run as many times as you like to look at your result table, then press Submit once. Your result is compared with the expected one: the same columns, the same rows, in any order unless the case asks for an order.</li>
<li><strong>READ.</strong> You get a query that already exists and the tables it runs on. You work out what it returns and type the one value the case asks for. This trains the skill of reading someone else's SQL, which is most of the real job.</li>
</ul>
<h2>Scoring and streaks</h2>
<p>Each case is right or wrong; there is no partial credit and no timer. Your day score is how many of the day's cases you cracked. A case you cannot do can be skipped: it counts as wrong and shows the model answer, so you always learn something. Play on consecutive days to build a streak.</p>
<h2>Difficulty</h2>
<p>Cases run from level 1 (one SELECT with a WHERE) to level 5 (the hardest case of the day). The topics are the ones data analysts, data scientists and engineers meet at work: joins, aggregation, NULL surprises, window functions and date handling.</p>
<h2>Sharing</h2>
<p>The Share button copies a short line with your score and the day number. It names no query and shows no answer, so it is safe to post. Nothing is posted for you.</p>
<h2>The archive</h2>
<p>Earlier days stay playable in the archive. Archive plays do not count toward the streak.</p>
<h2>What runs where</h2>
<p>The SQL runs in your browser on a real SQLite engine compiled to WebAssembly. There are no accounts, no sign-up and no server that receives your answers. Your progress is stored on your own device. The full details are on the <a href="/privacy.html">privacy page</a>.</p>
<h2>Learn the ideas first</h2>
<p>If a case stumps you, the <a href="/sql-lessons/">SQL lessons</a> explain the ideas behind finished days, each with a small worked example. See also the <a href="/faq/">FAQ</a> and the <a href="/about/">about page</a>.</p>`,
  },
  about: {
    title: 'About QUIPU: a daily SQL game and how it is checked',
    desc: 'QUIPU is a free daily SQL game for data analysts, scientists and engineers. What a quipu is, who the game is for, and how each case is verified on two SQLite builds.',
    h1: 'About QUIPU',
    body: `<p>QUIPU is a free daily puzzle game about SQL. It is made for people who work with data: analysts, data scientists and data engineers, and for anyone learning to become one. It takes a few minutes a day.</p>
<h2>What is a quipu?</h2>
<p>A quipu (also spelled khipu) is the knotted-cord record the Inca used to keep counts, ledgers and other numbers. It is among the oldest known data tables, built from cords, knots and positions instead of rows and columns. The game borrows the name because every case is a small ledger you have to read correctly.</p>
<h2>Who it is for</h2>
<p>QUIPU suits people who already write a little SQL and want regular practice on the parts that go wrong in real work: joins that multiply rows, NULL surprises, window functions and date handling. It also works as warm-up practice before a data interview. It is not a full course; the <a href="/sql-lessons/">lessons</a> explain single ideas in plain language.</p>
<h2>How the cases are checked</h2>
<p>A wrong puzzle is worse than no puzzle, so no case is published on one engine's word. Each case is run on <strong>two different SQLite builds</strong>: sql.js, which is the engine your browser runs when you play, and the SQLite built into Node.js. The case is accepted only when both builds produce the same result and that result matches the answer worked out by hand when the case was written. Your own query is then judged by comparing its result table with the expected one. The comparison treats numbers, text and NULL as different kinds of value, ignores row order unless the case asks for an order, and counts duplicate rows.</p>
<h2>Why SQLite?</h2>
<p>SQLite is small, standard enough to teach the core of the language, and it runs inside a web page without any server. According to the 2025 Stack Overflow Developer Survey, 58.6 percent of respondents use SQL, and 61.3 percent of professional developers do (see the ${SRC('https://survey.stackoverflow.co/2025/technology', 'survey results')}), which is why SQL is the first language QUIPU teaches. Most of what you practice here carries over to PostgreSQL, MySQL, SQL Server and BigQuery, and the lessons point out where dialects differ.</p>
<h2>Privacy</h2>
<p>There are no accounts. Your progress stays in your browser. See the <a href="/privacy.html">privacy page</a> for exactly what is stored.</p>
<h2>More</h2>
<p>Read <a href="/how-to-play/">how to play</a>, the <a href="/faq/">FAQ</a>, or go straight to <a href="/">today's cases</a>.</p>`,
  },
  faq: {
    title: 'QUIPU FAQ: the daily SQL game, answered',
    desc: 'Answers about QUIPU, the free daily SQL game: cost, accounts, which SQL dialect, how answers are judged, streaks, skipping, and where your progress is stored.',
    h1: 'QUIPU: frequently asked questions',
    qa: [
      ['What is QUIPU?', 'QUIPU is a free daily SQL game for data analysts, data scientists and data engineers. Each day has two cases, an easier one and a harder one, played in the browser.'],
      ['Is it free? Do I need an account?', 'It is free and there is no account, no sign-up and no email address. Your progress is saved on your own device.'],
      ['Which SQL dialect does it use?', 'SQLite, running in your browser as WebAssembly. The core of the language (SELECT, JOIN, GROUP BY, window functions, CTEs) is the same in PostgreSQL, MySQL and SQL Server. Where SQLite differs, such as in its date functions, the lessons say so.'],
      ['How are my answers judged?', 'Your query runs on the case data and its result table is compared with the expected result. Column count and values must match. Row order only matters when the case asks for an order. Column names only matter when the case asks you to name a column. A case is either right or wrong, with no partial credit.'],
      ['What is the difference between a READ case and a WRITE case?', 'In a WRITE case you type the query. In a READ case you are shown a query and the tables and type the value it would return.'],
      ['Can I run my query more than once?', 'Yes. Run is unlimited so you can inspect your result. Submit counts once.'],
      ['Can I skip a case?', 'Yes. A skip counts as wrong and shows the model answer.'],
      ['How does the streak work?', 'Play the day on its own day and the streak grows. Archive days do not count toward the streak.'],
      ['Where is my progress stored?', 'In your browser, in localStorage on your device. Clearing site data removes it. Your progress and answers are never sent to a server. The site does use anonymous page-view analytics from its host, Vercel, with no cookies and no personal data; see the privacy page.'],
      ['Are the datasets real?', 'No. Every table is made up for the game. It is a game, not advice.'],
      ['Can I learn SQL from it?', 'It is practice, not a course. The SQL lessons explain single ideas with small worked examples, and the answers to finished days are in the archive.'],
      ['Is it good practice for data interviews?', 'The cases target topics interviewers like: joins that multiply rows, NULL surprises, window functions and date handling. Two cases a day is a light habit that adds up.'],
    ],
  },
};

export const FAQ_INTRO = '<p>Short answers about QUIPU, the free daily SQL game. For the rules see <a href="/how-to-play/">how to play</a>; for the background see the <a href="/about/">about page</a>.</p>';
