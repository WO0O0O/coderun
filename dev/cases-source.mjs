// Authoring source for the real cases (dev only, never shipped). All data is made up.
// Expected results, READ results and answers are HAND-DERIVED here; dev/make-cases.mjs runs every query on two SQLite builds and refuses to
// write the data file unless the engines agree with each other AND with these hand-derived values. `trap` is the tempting wrong answer of a
// READ case (checked to differ from the answer). `mutants` are plausible wrong WRITE queries that must not pass; `alternatives` must pass.
const T = (name, columns, rows) => ({ name, columns: columns.map(([n, t]) => ({ name: n, type: t })), rows });

const subscriptions = T('subscriptions', [['id', 'INTEGER'], ['customer', 'TEXT'], ['plan', 'TEXT'], ['status', 'TEXT'], ['mrr', 'INTEGER']], [
  [1, 'acme', 'pro', 'active', 49], [2, 'bluth', 'pro', 'active', 49], [3, 'cyber', 'free', 'active', 0], [4, 'dunder', 'pro', 'churned', 49], [5, 'evil', 'team', 'active', 99],
  [6, 'fizz', 'free', 'churned', 0], [7, 'globex', 'team', 'active', 99], [8, 'hooli', 'free', 'active', 0], [9, 'initech', 'pro', 'active', 49], [10, 'umbrella', 'team', 'churned', 99]]);
const users = T('users', [['id', 'INTEGER'], ['name', 'TEXT'], ['plan', 'TEXT']], [[1, 'ada', 'pro'], [2, 'ben', 'pro'], [3, 'cy', 'free'], [4, 'dee', 'free']]);
const invoices = T('invoices', [['id', 'INTEGER'], ['user_id', 'INTEGER'], ['amount', 'INTEGER']], [[1, 1, 49], [2, 1, 49], [3, 1, 49], [4, 2, 49], [5, 3, 0]]);
const customers = T('customers', [['id', 'INTEGER'], ['name', 'TEXT'], ['country', 'TEXT']], [[1, 'ada', 'UK'], [2, 'ben', 'US'], [3, 'cy', 'US'], [4, 'dee', 'DE'], [5, 'eli', 'UK']]);
const orders = T('orders', [['id', 'INTEGER'], ['customer_id', 'INTEGER'], ['total', 'INTEGER'], ['status', 'TEXT']], [
  [1, 1, 30, 'paid'], [2, 1, 20, 'paid'], [3, 2, 50, 'refunded'], [4, 3, 10, 'paid'], [5, 3, 15, 'paid'], [6, 3, 25, 'paid'], [7, 5, 40, 'paid'], [8, null, 5, 'draft']]);

// ---- batch B1 tables (pool days 2 and 3) ----
const readings = T('readings', [['id', 'INTEGER'], ['sensor', 'TEXT'], ['temp_c', 'INTEGER'], ['shift', 'TEXT']], [
  [1, 'alpha', 64, 'day'], [2, 'bravo', 71, 'day'], [3, 'alpha', 72, 'night'], [4, 'charlie', 70, 'day'], [5, 'bravo', 68, 'night'], [6, 'charlie', 75, 'night'], [7, 'delta', 70, 'night'], [8, 'alpha', 81, 'day']]);
const signups = T('signups', [['id', 'INTEGER'], ['name', 'TEXT'], ['plan', 'TEXT'], ['signed_up', 'TEXT']], [
  [1, 'ada', 'pro', '2026-02-27'], [2, 'ben', 'free', '2026-03-01'], [3, 'cy', 'pro', '2026-03-09'], [4, 'dee', 'free', '2026-03-15'], [5, 'eli', 'pro', '2026-03-30'],
  [6, 'fay', 'free', '2026-03-31'], [7, 'gus', 'pro', '2026-03-31'], [8, 'hal', 'free', '2026-04-01'], [9, 'ivy', 'pro', '2026-03-02'], [10, 'jo', 'free', '2026-03-31']]);
const payouts = T('payouts', [['id', 'INTEGER'], ['crew', 'TEXT'], ['status', 'TEXT'], ['amount', 'INTEGER']], [
  [1, 'red', 'paid', 60], [2, 'red', 'paid', 50], [3, 'red', 'void', 40], [4, 'blue', 'paid', 100], [5, 'blue', 'void', 25], [6, 'green', 'paid', 45], [7, 'green', 'paid', 70], [8, 'gold', 'paid', 90], [9, 'gold', 'void', 20]]);
const services = T('services', [['id', 'INTEGER'], ['name', 'TEXT'], ['tier', 'TEXT']], [[1, 'api', 'core'], [2, 'billing', 'core'], [3, 'cache', 'support'], [4, 'db', 'core'], [5, 'edge', 'support']]);
const incidents = T('incidents', [['id', 'INTEGER'], ['service_id', 'INTEGER'], ['severity', 'TEXT']], [
  [1, 1, 'high'], [2, 1, 'low'], [3, 1, 'high'], [4, 2, 'low'], [5, 3, 'medium'], [6, 4, 'high'], [7, 4, 'low']]);
const accounts = T('accounts', [['id', 'INTEGER'], ['name', 'TEXT']], [[1, 'ember'], [2, 'flint'], [3, 'gale'], [4, 'haze']]);
const charges = T('charges', [['id', 'INTEGER'], ['account_id', 'INTEGER'], ['amount', 'INTEGER']], [[1, 1, 100], [2, 1, 50], [3, 2, 80], [4, 3, 40], [5, 3, 60]]);
const credits = T('credits', [['id', 'INTEGER'], ['account_id', 'INTEGER'], ['amount', 'INTEGER']], [[1, 1, 20], [2, 1, 10], [3, 1, 5], [4, 3, 30]]);
const samples = T('samples', [['id', 'INTEGER'], ['label', 'TEXT'], ['reading', 'INTEGER']], [
  [1, 's01', 82], [2, 's02', null], [3, 's03', 91], [4, 's04', 67], [5, 's05', null], [6, 's06', 74], [7, 's07', 58], [8, 's08', 88]]);
const checks = T('checks', [['id', 'INTEGER'], ['service', 'TEXT'], ['status', 'TEXT']], [
  [1, 'api', 'pass'], [2, 'api', 'fail'], [3, 'db', 'pass'], [4, 'db', 'skip'], [5, 'cache', 'fail'], [6, 'cache', 'pass'], [7, 'edge', 'fail'], [8, 'edge', 'pass'], [9, 'billing', 'skip']]);
const history = T('history', [['id', 'INTEGER'], ['user_id', 'INTEGER'], ['theme', 'TEXT'], ['saved_at', 'TEXT']], [
  [1, 1, 'light', '2026-03-01'], [2, 1, 'dark', '2026-03-05'], [3, 2, 'dark', '2026-03-02'], [4, 2, 'light', '2026-03-02'], [5, 3, 'light', '2026-03-03'], [6, 3, 'dark', '2026-03-04'], [7, 4, 'light', '2026-03-01']]);
const tickets = T('tickets', [['id', 'INTEGER'], ['title', 'TEXT']], [[1, 'login loop'], [2, 'slow export'], [3, 'bad invoice'], [4, 'dark mode'], [5, 'api timeout'], [6, 'wrong total']]);
const replies = T('replies', [['id', 'INTEGER'], ['ticket_id', 'INTEGER'], ['author_role', 'TEXT']], [[1, 1, 'staff'], [2, 1, 'customer'], [3, 2, 'customer'], [4, 3, 'staff'], [5, 5, 'customer'], [6, 5, 'customer'], [7, 6, 'staff']]);
const events = T('events', [['id', 'INTEGER'], ['user_id', 'INTEGER'], ['step', 'TEXT'], ['minute', 'INTEGER']], [
  [1, 1, 'view', 10], [2, 1, 'buy', 15], [3, 2, 'buy', 5], [4, 2, 'view', 20], [5, 3, 'view', 3], [6, 3, 'view', 9], [7, 3, 'buy', 12], [8, 4, 'view', 7], [9, 5, 'buy', 8], [10, 6, 'view', 30], [11, 6, 'buy', 30]]);

// ---- batch B2 tables (pool days 4 and 5) ----
const logins = T('logins', [['id', 'INTEGER'], ['user_name', 'TEXT'], ['country', 'TEXT']], [
  [1, 'ada', 'DE'], [2, 'ben', 'US'], [3, 'cy', 'DE'], [4, 'dee', 'FR'], [5, 'eli', 'US'], [6, 'fay', 'DE'], [7, 'gus', 'NL']]);
const jobs = T('jobs', [['id', 'INTEGER'], ['name', 'TEXT'], ['state', 'TEXT']], [
  [1, 'backup', 'done'], [2, 'export', 'failed'], [3, 'import', null], [4, 'report', 'done'], [5, 'sync', 'running'], [6, 'purge', null], [7, 'index', 'failed'], [8, 'mail', 'done']]);
const hauls = T('hauls', [['id', 'INTEGER'], ['crew', 'TEXT'], ['amount', 'INTEGER']], [
  [1, 'red', 40], [2, 'red', 60], [3, 'blue', 30], [4, 'blue', 20], [5, 'blue', 25], [6, 'blue', 45], [7, 'green', 90], [8, 'gold', 70], [9, 'gold', 80]]);
const prices = T('prices', [['id', 'INTEGER'], ['plan', 'TEXT'], ['price', 'INTEGER'], ['valid_from', 'TEXT'], ['valid_to', 'TEXT']], [
  [1, 'pro', 40, '2026-01-01', '2026-03-31'], [2, 'pro', 45, '2026-03-31', '2026-06-30'], [3, 'pro', 50, '2026-06-30', '2026-12-31']]);
const sales = T('sales', [['id', 'INTEGER'], ['plan', 'TEXT'], ['sold_on', 'TEXT']], [
  [1, 'pro', '2026-02-10'], [2, 'pro', '2026-03-31'], [3, 'pro', '2026-05-01'], [4, 'pro', '2026-06-30'], [5, 'pro', '2026-08-15']]);
const deals = T('deals', [['id', 'INTEGER'], ['region', 'TEXT'], ['rep', 'TEXT'], ['amount', 'INTEGER']], [
  [1, 'north', 'ann', 500], [2, 'north', 'bob', 300], [3, 'north', 'cat', 700], [4, 'north', 'dan', 200], [5, 'south', 'eve', 400], [6, 'south', 'fay', 600], [7, 'south', 'gus', 100],
  [8, 'east', 'hal', 250], [9, 'east', 'ivy', 900], [10, 'east', 'jo', 350], [11, 'east', 'kim', 150], [12, 'east', 'lee', 800], [13, 'west', 'max', 450]]);
const files = T('files', [['id', 'INTEGER'], ['name', 'TEXT']], [
  [1, 'sales_2026.csv'], [2, 'sales-2026.csv'], [3, 'salesQ2026.csv'], [4, 'sales2026.csv'], [5, 'sales_2025.csv'], [6, 'notes_2026.txt']]);
const sessions = T('sessions', [['id', 'INTEGER'], ['channel', 'TEXT'], ['bought', 'INTEGER']], [
  [1, 'search', 1], [2, 'search', 1], [3, 'email', 1], [4, 'email', 0], [5, 'social', 1], [6, 'social', 1], [7, 'search', 0], [8, 'email', 1]]);
const pings = T('pings', [['id', 'INTEGER'], ['host', 'TEXT'], ['ms', 'INTEGER']], [[1, 'web', 22], [2, 'db', 95], [3, 'web', 12], [4, 'api', 30], [5, 'db', 15], [6, 'api', 18]]);
const payments = T('payments', [['id', 'INTEGER'], ['paid_at', 'TEXT'], ['amount', 'INTEGER']], [
  [1, '2025-12-31 23:59:59', 10], [2, '2026-01-01 00:00:00', 20], [3, '2026-01-15 12:30:00', 30], [4, '2026-01-31 23:59:59', 5], [5, '2026-02-01 00:00:00', 40], [6, '2026-02-14 09:00:00', 15],
  [7, '2026-02-28 18:45:00', 25], [8, '2025-02-10 08:00:00', 50], [9, '2025-12-05 10:00:00', 60], [10, '2026-03-01 00:00:00', 35]]);
const traffic = T('traffic', [['id', 'INTEGER'], ['day', 'TEXT'], ['visits', 'INTEGER']], [[1, '2026-03-03', 130], [2, '2026-03-01', 100], [3, '2026-03-04', 120], [4, '2026-03-02', 110], [5, '2026-03-05', 150]]);

// ---- batch B3 tables (pool days 6 and 7) ----
const sightings = T('sightings', [['id', 'INTEGER'], ['crew', 'TEXT']], [
  [1, 'Red'], [2, ' red'], [3, 'BLUE'], [4, 'blue '], [5, 'green'], [6, 'Green'], [7, 'Gold '], [8, 'red']]);
const northCrew = T('north_crew', [['id', 'INTEGER'], ['name', 'TEXT']], [[1, 'ada'], [2, 'ben'], [3, 'cy'], [4, 'dee'], [5, 'eli']]);
const southCrew = T('south_crew', [['id', 'INTEGER'], ['name', 'TEXT']], [[1, 'cy'], [2, 'dee'], [3, 'fay'], [4, 'gus']]);
const takes = T('takes', [['id', 'INTEGER'], ['crew', 'TEXT'], ['amount', 'INTEGER']], [[1, 'red', 60], [2, 'red', 40], [3, 'blue', 25], [4, 'blue', 35], [5, 'green', 40]]);
const drops = T('drops', [['id', 'INTEGER'], ['label', 'TEXT'], ['day', 'TEXT'], ['amount', 'INTEGER']], [
  [1, 'c', '2026-03-02', 5], [2, 'a', '2026-03-01', 10], [3, 'd', '2026-03-03', 15], [4, 'b', '2026-03-02', 20]]);
const purchases = T('purchases', [['id', 'INTEGER'], ['customer', 'TEXT'], ['bought_on', 'TEXT']], [
  [1, 'ada', '2026-01-05'], [2, 'ben', '2026-01-12'], [3, 'cy', '2026-01-20'], [4, 'ada', '2026-02-10'], [5, 'ada', '2026-02-20'], [6, 'cy', '2026-02-02'], [7, 'dee', '2026-02-03'],
  [8, 'eli', '2026-02-14'], [9, 'fay', '2026-02-25'], [10, 'ada', '2026-03-03'], [11, 'ben', '2026-03-15'], [12, 'dee', '2026-03-04'], [13, 'fay', '2026-03-30'], [14, 'gus', '2026-03-08']]);
const rates = T('rates', [['id', 'INTEGER'], ['name', 'TEXT'], ['base', 'INTEGER'], ['override', 'INTEGER']], [
  [1, 'ember', 100, null], [2, 'flint', 100, 80], [3, 'gale', 60, null], [4, 'haze', null, null], [5, 'iron', null, 70]]);
const bids = T('bids', [['id', 'INTEGER'], ['crew', 'TEXT'], ['amount', 'INTEGER']], [
  [1, 'red', 20], [2, 'blue', 100], [3, 'red', 49], [4, 'gold', 60], [5, 'green', 130], [6, 'blue', 50], [7, 'gold', 10], [8, 'green', 99], [9, 'red', 75]]);
const staff = T('staff', [['id', 'INTEGER'], ['name', 'TEXT'], ['boss_id', 'INTEGER'], ['pay', 'INTEGER']], [
  [1, 'ada', null, 90], [2, 'ben', 1, 70], [3, 'cy', 1, 95], [4, 'dee', 2, 70], [5, 'eli', 2, 75], [6, 'fay', 3, 50], [7, 'gus', null, 80]]);
const applicants = T('applicants', [['id', 'INTEGER'], ['email', 'TEXT'], ['created_at', 'TEXT']], [
  [1, 'ada@x.io', '2026-03-05 09:00'], [2, 'ben@x.io', '2026-03-01 10:00'], [3, 'ada@x.io', '2026-03-02 08:30'], [4, 'cy@x.io', '2026-03-07 12:00'],
  [5, 'ben@x.io', '2026-03-06 18:00'], [6, 'ada@x.io', '2026-03-09 07:45'], [7, 'dee@x.io', '2026-03-04 14:20'], [8, 'cy@x.io', '2026-03-03 16:10']]);
const clicks = T('clicks', [['id', 'INTEGER'], ['user_name', 'TEXT'], ['minute', 'INTEGER']], [
  [1, 'ada', 40], [2, 'ben', 50], [3, 'ada', 0], [4, 'cy', 20], [5, 'ada', 100], [6, 'ben', 5], [7, 'ada', 10], [8, 'ada', 41], [9, 'ben', 95]]);

// ---- batch B4 tables (pool days -2 and -1, the gentle back days; no NULLs on purpose) ----
const passes = T('passes', [['id', 'INTEGER'], ['guest', 'TEXT'], ['days', 'INTEGER'], ['fee', 'INTEGER']], [
  [1, 'ada', 3, 10], [2, 'ben', 1, 25], [3, 'cy', 2, 15], [4, 'dee', 5, 8], [5, 'eli', 4, 12]]);
const arrivals = T('arrivals', [['id', 'INTEGER'], ['guest', 'TEXT'], ['door', 'TEXT']], [
  [1, 'ada', 'front'], [2, 'ben', 'front'], [3, 'cy', 'side'], [4, 'dee', 'front'], [5, 'eli', 'back'], [6, 'fay', 'side'], [7, 'gus', 'front'], [8, 'hal', 'front']]);
const lockers = T('lockers', [['id', 'INTEGER'], ['floor_no', 'INTEGER'], ['rent', 'INTEGER']], [
  [1, 1, 10], [2, 1, 20], [3, 1, 25], [4, 2, 15], [5, 2, 9], [6, 3, 15], [7, 2, 20], [8, 3, 12], [9, 1, 5], [10, 2, 21]]);
const visits = T('visits', [['id', 'INTEGER'], ['door', 'TEXT'], ['kind', 'TEXT']], [
  [1, 'front', 'guest'], [2, 'front', 'guest'], [3, 'front', 'courier'], [4, 'side', 'guest'], [5, 'side', 'guest'], [6, 'back', 'guest'], [7, 'front', 'guest'],
  [8, 'side', 'courier'], [9, 'side', 'guest'], [10, 'back', 'courier'], [11, 'back', 'courier'], [12, 'front', 'courier'], [13, 'back', 'guest']]);
const doorLog = T('door_log', [['id', 'INTEGER'], ['guest', 'TEXT'], ['day', 'TEXT']], [
  [1, 'ada', '2026-04-01'], [2, 'ada', '2026-04-02'], [3, 'ben', '2026-04-01'], [4, 'ben', '2026-04-01'], [5, 'cy', '2026-04-02'], [6, 'dee', '2026-04-01'],
  [7, 'dee', '2026-04-02'], [8, 'dee', '2026-04-02'], [9, 'eli', '2026-04-03'], [10, 'eli', '2026-04-01'], [11, 'fay', '2026-04-02'], [12, 'fay', '2026-04-02']]);
const gear = T('gear', [['id', 'INTEGER'], ['item', 'TEXT'], ['price', 'INTEGER']], [
  [1, 'rope', 40], [2, 'torch', 15], [3, 'lockpick', 60], [4, 'gloves', 25], [5, 'mask', 55], [6, 'drill', 120], [7, 'tape', 5]]);
const stays = T('stays', [['id', 'INTEGER'], ['guest', 'TEXT'], ['check_in', 'TEXT'], ['check_out', 'TEXT']], [
  [1, 'ada', '2026-03-01', '2026-03-04'], [2, 'ben', '2026-03-10', '2026-03-11'], [3, 'cy', '2026-03-27', '2026-04-02']]);
const heists = T('heists', [['id', 'INTEGER'], ['name', 'TEXT'], ['crew_id', 'INTEGER'], ['loot', 'INTEGER']], [
  [1, 'bank', 1, 150], [2, 'mint', 2, 90], [3, 'depot', 2, 120], [4, 'gala', 3, 100], [5, 'dock', 4, 60], [6, 'vault', 1, 200]]);
const crewNames = T('crews', [['id', 'INTEGER'], ['name', 'TEXT']], [[1, 'red'], [2, 'blue'], [3, 'green'], [4, 'gold']]);
const scores = T('scores', [['id', 'INTEGER'], ['player', 'TEXT'], ['pts', 'INTEGER']], [[1, 'ada', 90], [2, 'ben', 85], [3, 'cy', 85], [4, 'dee', 80], [5, 'eli', 70]]);

// READ answer rules: 'rowcount', 'cell:r:c', 'find:<first column value>:<column index>', 'max:<column index>'.
export function readAnswer(c, res) {
  const [k, a, b] = c.rule.split(':');
  if (k === 'rowcount') return res.rows.length;
  if (k === 'cell') return res.rows[Number(a)][Number(b)];
  if (k === 'find') return res.rows.find((r) => r[0] === a)[Number(b)];
  if (k === 'max') return Math.max(...res.rows.map((r) => r[Number(a)]));
  throw new Error('unknown rule ' + c.rule);
}

const SOURCE_DAYS = [
  { day: 0, cases: [
    { id: 'sql-0007-1', kind: 'write', level: 1, concepts: ['select', 'where'], title: 'The inside crew',
      question: 'Which customers are on the team plan? Show the customer name only.',
      tables: [subscriptions],
      reference: "SELECT customer FROM subscriptions WHERE plan = 'team'", alternatives: ["SELECT customer FROM subscriptions WHERE plan IN ('team')"],
      mutants: ["SELECT customer FROM subscriptions WHERE plan = 'pro'", 'SELECT customer FROM subscriptions', "SELECT customer FROM subscriptions WHERE plan = 'team' AND status = 'active'"],
      expected: { columns: ['customer'], rows: [['evil'], ['globex'], ['umbrella']] },
      idea: 'WHERE keeps only the rows that match. Without it you get every customer; with an extra condition you lose rows the question wants.' },
    { id: 'sql-0007-2', kind: 'read', level: 2, concepts: ['where', 'count'], title: 'The paying count',
      question: 'What number does this query return in column n?',
      query: "SELECT COUNT(*) AS n\nFROM subscriptions\nWHERE status = 'active' AND mrr > 0", tables: [subscriptions],
      result: { columns: ['n'], rows: [[5]] }, rule: 'cell:0:0', answer: 5, trap: 7,
      idea: 'Both conditions must hold. Seven subscriptions are active, but two of them are free (mrr 0), so only five count.' },
    { id: 'sql-0007-3', kind: 'write', level: 3, concepts: ['where', 'group-by', 'count'], title: 'The vault count',
      question: 'How many active subscriptions does each plan have? Show the plan and the count, with the count named n.',
      tables: [subscriptions], needAlias: ['n'],
      reference: "SELECT plan, COUNT(*) AS n FROM subscriptions WHERE status = 'active' GROUP BY plan", alternatives: ["SELECT plan, COUNT(1) AS n FROM subscriptions WHERE status = 'active' GROUP BY plan"],
      mutants: ['SELECT plan, COUNT(*) AS n FROM subscriptions GROUP BY plan', "SELECT plan, COUNT(*) AS n FROM subscriptions WHERE status = 'churned' GROUP BY plan", "SELECT status, COUNT(*) AS n FROM subscriptions WHERE status = 'active' GROUP BY status"],
      expected: { columns: ['plan', 'n'], rows: [['free', 2], ['pro', 3], ['team', 2]] },
      idea: 'WHERE removes the rows you do not want before GROUP BY makes the groups, so COUNT(*) only counts what is left.' },
    { id: 'sql-0007-4', kind: 'read', level: 4, concepts: ['left-join', 'fan-out', 'count'], title: 'The double count',
      question: 'What number does the pro row show in column n?',
      query: 'SELECT u.plan, COUNT(*) AS n\nFROM users u\nLEFT JOIN invoices i ON i.user_id = u.id\nGROUP BY u.plan', tables: [users, invoices],
      result: { columns: ['plan', 'n'], rows: [['free', 2], ['pro', 4]] }, rule: 'find:pro:1', answer: 4, trap: 2,
      idea: 'A LEFT JOIN repeats a user once for every invoice, so COUNT(*) counts invoice rows (and one row for a user with none), not users.' },
    { id: 'sql-0007-5', kind: 'write', level: 5, concepts: ['window', 'running-total'], title: 'The running tab',
      question: 'For the active customers, show customer, mrr and the running total of mrr in id order. Name the running total running.',
      tables: [subscriptions], needAlias: ['running'],
      reference: "SELECT customer, mrr, SUM(mrr) OVER (ORDER BY id) AS running FROM subscriptions WHERE status = 'active'",
      alternatives: ["SELECT customer, mrr, SUM(mrr) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running FROM subscriptions WHERE status = 'active'"],
      mutants: ["SELECT customer, mrr, SUM(mrr) OVER () AS running FROM subscriptions WHERE status = 'active'", "SELECT customer, mrr, SUM(mrr) AS running FROM subscriptions WHERE status = 'active'", 'SELECT customer, mrr, SUM(mrr) OVER (ORDER BY id) AS running FROM subscriptions'],
      expected: { columns: ['customer', 'mrr', 'running'], rows: [['acme', 49, 49], ['bluth', 49, 98], ['cyber', 0, 98], ['evil', 99, 197], ['globex', 99, 296], ['hooli', 0, 296], ['initech', 49, 345]] },
      idea: 'A window function keeps every row and adds a number computed over an ordered frame. ORDER BY inside OVER makes the sum a running total; WHERE decides which rows are in the window at all.' },
  ] },
  { day: 1, cases: [
    { id: 'sql-0008-1', kind: 'read', level: 1, concepts: ['where', 'order-by'], title: 'The head count',
      question: 'How many rows does this query return?',
      query: "SELECT name\nFROM customers\nWHERE country = 'US'\nORDER BY name", tables: [customers],
      result: { columns: ['name'], rows: [['ben'], ['cy']] }, rule: 'rowcount', answer: 2, trap: 5,
      idea: 'WHERE filters the rows first; ORDER BY only sorts what is left. Two customers are in the US.' },
    { id: 'sql-0008-2', kind: 'write', level: 2, concepts: ['where', 'group-by', 'sum'], title: 'The takings',
      question: 'What is the total of paid orders for each customer? Show customer_id and the total named revenue.',
      tables: [orders], needAlias: ['revenue'],
      reference: "SELECT customer_id, SUM(total) AS revenue FROM orders WHERE status = 'paid' GROUP BY customer_id", alternatives: [],
      mutants: ['SELECT customer_id, SUM(total) AS revenue FROM orders GROUP BY customer_id', "SELECT customer_id, SUM(total) AS revenue FROM orders WHERE status <> 'refunded' GROUP BY customer_id", "SELECT customer_id, COUNT(*) AS revenue FROM orders WHERE status = 'paid' GROUP BY customer_id"],
      expected: { columns: ['customer_id', 'revenue'], rows: [[1, 50], [3, 50], [5, 40]] },
      idea: 'Filter to the status you mean, then group. "Not refunded" is not the same as "paid": a draft order has neither.' },
    { id: 'sql-0008-3', kind: 'read', level: 3, concepts: ['not-in', 'null'], title: 'The empty vault',
      question: 'What number does this query return?',
      query: 'SELECT COUNT(*) AS n\nFROM customers\nWHERE id NOT IN (SELECT customer_id FROM orders)', tables: [customers, orders],
      result: { columns: ['n'], rows: [[0]] }, rule: 'cell:0:0', answer: 0, trap: 1,
      idea: 'One order has a NULL customer_id. id NOT IN (..., NULL) is never true, so no customer passes. Use NOT EXISTS or filter the NULLs out.' },
    { id: 'sql-0008-4', kind: 'write', level: 4, concepts: ['anti-join', 'not-exists'], title: 'The no-shows',
      question: 'Which customers have no paid order? Show the customer name only.',
      tables: [customers, orders],
      reference: "SELECT c.name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND o.status = 'paid')",
      alternatives: ["SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid' WHERE o.id IS NULL", "SELECT name FROM customers WHERE id NOT IN (SELECT customer_id FROM orders WHERE status = 'paid')"],
      mutants: ['SELECT name FROM customers', 'SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL', 'SELECT name FROM customers WHERE id NOT IN (SELECT customer_id FROM orders)'],
      expected: { columns: ['name'], rows: [['ben'], ['dee']] },
      idea: 'An anti-join keeps the rows with no match. Put the "paid" test inside the match (the subquery or the ON clause), not in the outer WHERE, or ben (refunded only) is lost.' },
    { id: 'sql-0008-5', kind: 'read', level: 5, concepts: ['window', 'partition', 'running-total'], title: 'The running vault',
      question: 'What is the largest value in the running column?',
      query: "SELECT customer_id, total,\n       SUM(total) OVER (PARTITION BY customer_id ORDER BY id) AS running\nFROM orders\nWHERE status = 'paid'\nORDER BY customer_id, id", tables: [orders],
      result: { columns: ['customer_id', 'total', 'running'], rows: [[1, 30, 30], [1, 20, 50], [3, 10, 10], [3, 15, 25], [3, 25, 50], [5, 40, 40]] }, rule: 'max:2', answer: 50, trap: 40,
      idea: 'PARTITION BY restarts the running total for each customer. The last row printed (40) is not the biggest: customers 1 and 3 both reach 50.' },
  ] },
  // ---- batch B1: authoring day A2 = pool day 2 (ramp 1-5, WRITE READ WRITE READ WRITE) ----
  { day: 2, flavour: 'Two crews, one vault, and a bill nobody wants to split.', cases: [
    { id: 'sql-0009-1', kind: 'write', level: 1, concepts: ['where', 'comparison'], title: 'The heat check',
      question: 'Which readings are strictly above 70 degrees? Show the sensor and temp_c.',
      tables: [readings],
      reference: 'SELECT sensor, temp_c FROM readings WHERE temp_c > 70', alternatives: ['SELECT sensor, temp_c FROM readings WHERE NOT temp_c <= 70 ORDER BY temp_c'],
      mutants: ['SELECT sensor, temp_c FROM readings WHERE temp_c >= 70', 'SELECT sensor, temp_c FROM readings', 'SELECT sensor, temp_c FROM readings WHERE temp_c > 71'],
      expected: { columns: ['sensor', 'temp_c'], rows: [['bravo', 71], ['alpha', 72], ['charlie', 75], ['alpha', 81]] },
      idea: 'Strictly above means > and not >=: the two readings of exactly 70 stay out. WHERE keeps a row only if its own value passes the test.' },
    { id: 'sql-0009-2', kind: 'read', level: 2, concepts: ['dates', 'count', 'range'], title: 'The month-end miss',
      question: 'What number does this query return in column n?',
      query: "SELECT COUNT(*) AS n\nFROM signups\nWHERE signed_up >= '2026-03-01'\n  AND signed_up < '2026-03-31'", tables: [signups],
      result: { columns: ['n'], rows: [[5]] }, rule: 'cell:0:0', answer: 5, trap: 8,
      idea: 'The upper bound is exclusive, so everything dated the 31st is dropped. Eight people signed up in March, but three of them on the 31st. Use < the first day of April, or <= the 31st.' },
    { id: 'sql-0009-3', kind: 'write', level: 3, concepts: ['where', 'group-by', 'having', 'sum'], title: 'The fat envelopes',
      question: "Which crews have been paid more than 100 in total? Count only payouts with status 'paid'. Show the crew and the total, with the total named total.",
      tables: [payouts], needAlias: ['total'],
      reference: "SELECT crew, SUM(amount) AS total FROM payouts WHERE status = 'paid' GROUP BY crew HAVING SUM(amount) > 100",
      alternatives: ["SELECT crew, total FROM (SELECT crew, SUM(amount) AS total FROM payouts WHERE status = 'paid' GROUP BY crew) WHERE total > 100"],
      mutants: ['SELECT crew, SUM(amount) AS total FROM payouts GROUP BY crew HAVING SUM(amount) > 100', "SELECT crew, SUM(amount) AS total FROM payouts WHERE status = 'paid' GROUP BY crew HAVING SUM(amount) >= 100",
        "SELECT crew, SUM(amount) AS total FROM payouts WHERE status = 'paid' AND amount > 100 GROUP BY crew", "SELECT crew, SUM(amount) AS total FROM payouts WHERE status = 'paid' GROUP BY crew"],
      expected: { columns: ['crew', 'total'], rows: [['green', 115], ['red', 110]] },
      idea: 'WHERE removes rows before the groups exist (void payouts go here, or every total grows). HAVING tests the finished totals. A total of exactly 100 is not more than 100.' },
    { id: 'sql-0009-4', kind: 'read', level: 4, concepts: ['left-join', 'where', 'row-loss'], title: 'The vanishing services',
      question: 'How many rows does this query return?',
      query: "SELECT s.name, COUNT(i.id) AS high_incidents\nFROM services s\nLEFT JOIN incidents i ON i.service_id = s.id\nWHERE i.severity = 'high'\nGROUP BY s.name\nORDER BY s.name", tables: [services, incidents],
      result: { columns: ['name', 'high_incidents'], rows: [['api', 2], ['db', 1]] }, rule: 'rowcount', answer: 2, trap: 5,
      idea: 'A LEFT JOIN keeps services with no incident, but they get NULL in every incident column, and WHERE i.severity = \'high\' throws those rows away again. The filter belongs in the ON clause to keep all five services.' },
    { id: 'sql-0009-5', kind: 'write', level: 5, concepts: ['fan-out', 'cte', 'left-join', 'coalesce'], title: 'The split bill',
      question: 'For every account, show its name, its total charges named charged and its total credits named credited. An account with no charges or no credits shows 0 there. Every account appears once.',
      tables: [accounts, charges, credits], needAlias: ['charged', 'credited'],
      reference: 'SELECT a.name, COALESCE((SELECT SUM(c.amount) FROM charges c WHERE c.account_id = a.id), 0) AS charged, COALESCE((SELECT SUM(k.amount) FROM credits k WHERE k.account_id = a.id), 0) AS credited FROM accounts a',
      alternatives: ['WITH c AS (SELECT account_id, SUM(amount) AS s FROM charges GROUP BY account_id), k AS (SELECT account_id, SUM(amount) AS s FROM credits GROUP BY account_id) SELECT a.name, COALESCE(c.s, 0) AS charged, COALESCE(k.s, 0) AS credited FROM accounts a LEFT JOIN c ON c.account_id = a.id LEFT JOIN k ON k.account_id = a.id'],
      mutants: ['SELECT a.name, COALESCE(SUM(c.amount), 0) AS charged, COALESCE(SUM(k.amount), 0) AS credited FROM accounts a LEFT JOIN charges c ON c.account_id = a.id LEFT JOIN credits k ON k.account_id = a.id GROUP BY a.name',
        'SELECT a.name, (SELECT SUM(c.amount) FROM charges c WHERE c.account_id = a.id) AS charged, (SELECT SUM(k.amount) FROM credits k WHERE k.account_id = a.id) AS credited FROM accounts a',
        'SELECT a.name, c.s AS charged, k.s AS credited FROM accounts a JOIN (SELECT account_id, SUM(amount) AS s FROM charges GROUP BY account_id) c ON c.account_id = a.id JOIN (SELECT account_id, SUM(amount) AS s FROM credits GROUP BY account_id) k ON k.account_id = a.id'],
      expected: { columns: ['name', 'charged', 'credited'], rows: [['ember', 150, 35], ['flint', 80, 0], ['gale', 100, 30], ['haze', 0, 0]] },
      idea: 'Joining two one-to-many tables at once multiplies the rows: ember has 2 charges and 3 credits, so 6 joined rows and every sum is inflated. Total each table on its own (a subquery or a CTE), then attach the totals and turn the gaps into 0.' },
  ] },
  // ---- batch B1: authoring day A3 = pool day 3 (plateau 1-2-3-3-4, READ WRITE READ WRITE READ) ----
  { day: 3, flavour: 'The inside man left blanks. Read between the rows.', cases: [
    { id: 'sql-0010-1', kind: 'read', level: 1, concepts: ['null', 'count'], title: 'The blank readings',
      question: 'What number does this query return in column n?',
      query: 'SELECT COUNT(reading) AS n\nFROM samples', tables: [samples],
      result: { columns: ['n'], rows: [[6]] }, rule: 'cell:0:0', answer: 6, trap: 8,
      idea: 'COUNT(column) counts only the rows where that column is not NULL; COUNT(*) counts every row. Two samples have no reading, so 6 and not 8.' },
    { id: 'sql-0010-2', kind: 'write', level: 2, concepts: ['conditional-aggregation', 'count', 'case'], title: 'The failed checks',
      question: "In one row, show failed, the number of checks with status 'fail', and total, the number of all checks in the table (skipped ones included).",
      tables: [checks], needAlias: ['failed', 'total'],
      reference: "SELECT SUM(CASE WHEN status = 'fail' THEN 1 ELSE 0 END) AS failed, COUNT(*) AS total FROM checks",
      alternatives: ["SELECT COUNT(CASE WHEN status = 'fail' THEN 1 END) AS failed, COUNT(*) AS total FROM checks", "SELECT (SELECT COUNT(*) FROM checks WHERE status = 'fail') AS failed, (SELECT COUNT(*) FROM checks) AS total"],
      mutants: ["SELECT COUNT(*) AS failed, COUNT(*) AS total FROM checks WHERE status = 'fail'", "SELECT COUNT(CASE WHEN status = 'fail' THEN 1 ELSE 0 END) AS failed, COUNT(*) AS total FROM checks", "SELECT SUM(CASE WHEN status <> 'pass' THEN 1 ELSE 0 END) AS failed, COUNT(*) AS total FROM checks"],
      expected: { columns: ['failed', 'total'], rows: [[3, 9]] },
      idea: 'A CASE expression inside an aggregate counts a subset without losing the other rows. COUNT counts every non-NULL value, so COUNT(CASE ... ELSE 0) counts all rows; give the other branch no value (NULL) or use SUM of 1 and 0.' },
    { id: 'sql-0010-3', kind: 'read', level: 3, concepts: ['join', 'max', 'dedup', 'ties'], title: 'The latest settings',
      question: 'How many rows does this query return?',
      query: 'SELECT h.user_id, h.theme\nFROM history h\nJOIN (SELECT user_id, MAX(saved_at) AS last_at\n      FROM history\n      GROUP BY user_id) m\n  ON m.user_id = h.user_id AND m.last_at = h.saved_at\nORDER BY h.user_id, h.id', tables: [history],
      result: { columns: ['user_id', 'theme'], rows: [[1, 'dark'], [2, 'dark'], [2, 'light'], [3, 'dark'], [4, 'light']] }, rule: 'rowcount', answer: 5, trap: 4,
      idea: 'Joining back on the latest time returns every row with that time. User 2 saved twice on the same day, so both rows come back: five rows for four users. To keep one row per user, break the tie (the highest id) or number the rows.' },
    { id: 'sql-0010-4', kind: 'write', level: 3, concepts: ['anti-join', 'not-exists', 'filter-in-match'], title: 'The silent line',
      question: 'Which tickets have never had a reply from staff (author_role = \'staff\')? Show the ticket id only, as id.',
      tables: [tickets, replies], needAlias: ['id'],
      reference: "SELECT t.id FROM tickets t WHERE NOT EXISTS (SELECT 1 FROM replies r WHERE r.ticket_id = t.id AND r.author_role = 'staff')",
      alternatives: ["SELECT t.id FROM tickets t LEFT JOIN replies r ON r.ticket_id = t.id AND r.author_role = 'staff' WHERE r.id IS NULL", "SELECT id FROM tickets WHERE id NOT IN (SELECT ticket_id FROM replies WHERE author_role = 'staff')"],
      mutants: ['SELECT t.id FROM tickets t LEFT JOIN replies r ON r.ticket_id = t.id WHERE r.id IS NULL', 'SELECT id FROM tickets WHERE id NOT IN (SELECT ticket_id FROM replies)',
        "SELECT t.id FROM tickets t LEFT JOIN replies r ON r.ticket_id = t.id WHERE r.author_role <> 'staff'", "SELECT id FROM tickets WHERE id NOT IN (SELECT ticket_id FROM replies WHERE author_role <> 'staff')"],
      expected: { columns: ['id'], rows: [[2], [4], [5]] },
      idea: 'An anti-join keeps the rows with no match, and "match" here means a staff reply, so the staff test goes inside the match (NOT EXISTS subquery or the ON clause). Tickets with only customer replies, and tickets with none, both stay.' },
    { id: 'sql-0010-5', kind: 'read', level: 4, concepts: ['self-join', 'funnel', 'count-distinct'], title: 'The order of events',
      question: 'What number does this query return in column n?',
      query: "SELECT COUNT(DISTINCT v.user_id) AS n\nFROM events v\nJOIN events b\n  ON b.user_id = v.user_id\n AND b.step = 'buy'\n AND b.minute > v.minute\nWHERE v.step = 'view'", tables: [events],
      result: { columns: ['n'], rows: [[2]] }, rule: 'cell:0:0', answer: 2, trap: 4,
      idea: 'A funnel needs the steps in order: the buy must come strictly after a view. Four users did both, but one bought before viewing and one did both in the same minute, so only two count. DISTINCT stops a user with two views counting twice.' },
  ] },
  // ---- batch B2: authoring day A4 = pool day 4 (ramp 1-5, WRITE READ WRITE READ WRITE) ----
  { day: 4, flavour: 'Every row has a twin. Find the real one.', cases: [
    { id: 'sql-0011-1', kind: 'write', level: 1, concepts: ['distinct', 'select'], title: 'One of each',
      question: 'Which countries have at least one login? List each country once. Show the country only.',
      tables: [logins],
      reference: 'SELECT DISTINCT country FROM logins', alternatives: ['SELECT country FROM logins GROUP BY country'],
      mutants: ['SELECT country FROM logins', 'SELECT DISTINCT user_name FROM logins', "SELECT DISTINCT country FROM logins WHERE country <> 'DE'"],
      expected: { columns: ['country'], rows: [['DE'], ['US'], ['FR'], ['NL']] },
      idea: 'Plain SELECT returns one row per login, so a country repeats once for every login from it. DISTINCT collapses identical result rows into one.' },
    { id: 'sql-0011-2', kind: 'read', level: 2, concepts: ['null', 'comparison', 'count'], title: 'The unfinished jobs',
      question: 'What number does this query return in column n?',
      query: "SELECT COUNT(*) AS n\nFROM jobs\nWHERE state <> 'done'", tables: [jobs],
      result: { columns: ['n'], rows: [[3]] }, rule: 'cell:0:0', answer: 3, trap: 5,
      idea: 'A comparison with NULL is never true, so a job with no state is not "<> done" either and the row is dropped. Five jobs are not done, but two of them have a NULL state, so only three pass. Test NULL on its own: state IS NULL OR state <> \'done\'.' },
    { id: 'sql-0011-3', kind: 'write', level: 3, concepts: ['cte', 'group-by', 'avg', 'sum'], title: 'Above the average crew',
      question: 'Which crews have a total take above the average of the crew totals? Show the crew and its total, with the total named total.',
      tables: [hauls], needAlias: ['total'],
      reference: 'WITH t AS (SELECT crew, SUM(amount) AS total FROM hauls GROUP BY crew) SELECT crew, total FROM t WHERE total > (SELECT AVG(total) FROM t)',
      alternatives: ['SELECT crew, SUM(amount) AS total FROM hauls GROUP BY crew HAVING SUM(amount) > (SELECT AVG(s) FROM (SELECT SUM(amount) AS s FROM hauls GROUP BY crew))'],
      mutants: ['SELECT crew, SUM(amount) AS total FROM hauls GROUP BY crew HAVING SUM(amount) > (SELECT AVG(amount) FROM hauls)', 'SELECT crew, amount AS total FROM hauls WHERE amount > (SELECT AVG(amount) FROM hauls)',
        'SELECT crew, SUM(amount) AS total FROM hauls GROUP BY crew', 'WITH t AS (SELECT crew, SUM(amount) AS total FROM hauls GROUP BY crew) SELECT crew, total FROM t WHERE total < (SELECT AVG(total) FROM t)'],
      expected: { columns: ['crew', 'total'], rows: [['blue', 120], ['gold', 150]] },
      idea: 'Two steps: total each crew first, then compare those totals with their own average. A CTE names the first step so both parts can use it. Averaging the raw rows instead gives a much smaller number and lets every crew through.' },
    { id: 'sql-0011-4', kind: 'read', level: 4, concepts: ['join', 'between', 'scd', 'row-duplication'], title: 'The price change day',
      question: 'How many rows does this query return?',
      query: 'SELECT s.id, p.price\nFROM sales s\nJOIN prices p\n  ON p.plan = s.plan\n AND s.sold_on BETWEEN p.valid_from AND p.valid_to\nORDER BY s.id, p.valid_from', tables: [sales, prices],
      result: { columns: ['id', 'price'], rows: [[1, 40], [2, 40], [2, 45], [3, 45], [4, 45], [4, 50], [5, 50]] }, rule: 'rowcount', answer: 7, trap: 5,
      idea: 'BETWEEN includes both ends, and each price row ends on the day the next one starts. A sale on 2026-03-31 or 2026-06-30 matches two price rows, so five sales return seven rows. Make the end exclusive: sold_on >= valid_from AND sold_on < valid_to.' },
    { id: 'sql-0011-5', kind: 'write', level: 5, concepts: ['window', 'row-number', 'top-n', 'partition'], title: 'The top two per region',
      question: 'For each region, show its two biggest deals: region, rep and amount. No two deals in a region have the same amount. A region with only one deal shows just that deal.',
      tables: [deals],
      reference: 'SELECT region, rep, amount FROM (SELECT region, rep, amount, ROW_NUMBER() OVER (PARTITION BY region ORDER BY amount DESC) AS rn FROM deals) AS r WHERE rn <= 2',
      alternatives: ['SELECT d.region, d.rep, d.amount FROM deals d WHERE (SELECT COUNT(*) FROM deals x WHERE x.region = d.region AND x.amount > d.amount) < 2'],
      mutants: ['SELECT region, rep, amount FROM deals ORDER BY amount DESC LIMIT 2', 'SELECT region, rep, amount FROM (SELECT region, rep, amount, ROW_NUMBER() OVER (ORDER BY amount DESC) AS rn FROM deals) AS r WHERE rn <= 2',
        'SELECT region, rep, amount FROM (SELECT region, rep, amount, ROW_NUMBER() OVER (PARTITION BY region ORDER BY amount DESC) AS rn FROM deals) AS r WHERE rn = 1',
        'SELECT region, rep, amount FROM (SELECT region, rep, amount, ROW_NUMBER() OVER (PARTITION BY region ORDER BY amount) AS rn FROM deals) AS r WHERE rn <= 2'],
      expected: { columns: ['region', 'rep', 'amount'], rows: [['east', 'ivy', 900], ['east', 'lee', 800], ['north', 'cat', 700], ['north', 'ann', 500], ['south', 'fay', 600], ['south', 'eve', 400], ['west', 'max', 450]] },
      idea: 'Top-N per group is a numbering job: ROW_NUMBER() OVER (PARTITION BY region ORDER BY amount DESC) restarts at 1 in every region, and a filter on that number keeps the first two. A global ORDER BY ... LIMIT 2 would give the two biggest deals overall.' },
  ] },
  // ---- batch B2: authoring day A5 = pool day 5 (plateau 1-2-3-3-4, READ WRITE READ WRITE READ) ----
  { day: 5, flavour: 'Clocks drift. Midnight is a matter of opinion.', cases: [
    { id: 'sql-0012-1', kind: 'read', level: 1, concepts: ['like', 'wildcard', 'count'], title: 'The file hunt',
      question: 'What number does this query return in column n?',
      query: "SELECT COUNT(*) AS n\nFROM files\nWHERE name LIKE 'sales_2026%'", tables: [files],
      result: { columns: ['n'], rows: [[3]] }, rule: 'cell:0:0', answer: 3, trap: 1,
      idea: 'In LIKE, _ matches any single character and % matches any run of characters. So sales_2026 also matches sales-2026 and salesQ2026. To match a literal underscore, escape it.' },
    { id: 'sql-0012-2', kind: 'write', level: 2, concepts: ['avg', 'integer-division', 'rate'], title: 'The buy rate',
      question: 'What share of the sessions ended in a purchase (bought = 1)? Show one number between 0 and 1, named rate.',
      tables: [sessions], needAlias: ['rate'],
      reference: 'SELECT AVG(bought) AS rate FROM sessions', alternatives: ['SELECT 1.0 * SUM(bought) / COUNT(*) AS rate FROM sessions', 'SELECT CAST(SUM(bought) AS REAL) / COUNT(*) AS rate FROM sessions'],
      mutants: ['SELECT SUM(bought) / COUNT(*) AS rate FROM sessions', 'SELECT SUM(bought) AS rate FROM sessions', 'SELECT COUNT(bought) * 1.0 / COUNT(*) AS rate FROM sessions', 'SELECT 1.0 * SUM(bought) / COUNT(DISTINCT channel) AS rate FROM sessions'],
      expected: { columns: ['rate'], rows: [[0.75]] },
      idea: 'Dividing one integer by another gives an integer in many engines, so 6 / 8 becomes 0. Make one side a decimal (1.0 * x, CAST ... AS REAL) or use AVG over a 0/1 column, which is the share of ones.' },
    { id: 'sql-0012-3', kind: 'read', level: 3, concepts: ['median', 'limit-offset', 'subquery'], title: 'The middle ping',
      question: 'What number does this query return in column median?',
      query: 'SELECT ms AS median\nFROM pings\nORDER BY ms\nLIMIT 1\nOFFSET (SELECT COUNT(*) / 2 FROM pings)', tables: [pings],
      result: { columns: ['median'], rows: [[22]] }, rule: 'cell:0:0', answer: 22, trap: 20,
      idea: 'With six values there is no single middle row. OFFSET 3 skips three rows and returns the fourth (22), the upper middle one. The median of an even count is the average of the two middle values, here (18 + 22) / 2 = 20.' },
    { id: 'sql-0012-4', kind: 'write', level: 3, concepts: ['dates', 'timestamps', 'group-by', 'strftime'], title: 'The monthly take',
      question: 'What is the total paid in each calendar month? Show the month as year and month, for example 2026-01, named month, and the total named total.',
      tables: [payments], needAlias: ['month', 'total'],
      reference: "SELECT strftime('%Y-%m', paid_at) AS month, SUM(amount) AS total FROM payments GROUP BY strftime('%Y-%m', paid_at)",
      alternatives: ['SELECT substr(paid_at, 1, 7) AS month, SUM(amount) AS total FROM payments GROUP BY substr(paid_at, 1, 7)'],
      mutants: ["SELECT strftime('%m', paid_at) AS month, SUM(amount) AS total FROM payments GROUP BY strftime('%m', paid_at)", "SELECT strftime('%Y', paid_at) AS month, SUM(amount) AS total FROM payments GROUP BY strftime('%Y', paid_at)",
        'SELECT substr(paid_at, 1, 10) AS month, SUM(amount) AS total FROM payments GROUP BY substr(paid_at, 1, 10)', "SELECT strftime('%Y-%m', paid_at) AS month, COUNT(*) AS total FROM payments GROUP BY strftime('%Y-%m', paid_at)"],
      expected: { columns: ['month', 'total'], rows: [['2025-02', 50], ['2025-12', 70], ['2026-01', 55], ['2026-02', 80], ['2026-03', 35]] },
      idea: 'Bucket by year and month together: grouping on the month number alone would merge February 2025 into February 2026. Truncate the timestamp (strftime or the first seven characters) and group by that. A payment at 23:59:59 belongs to its own month, and midnight starts the next.' },
    { id: 'sql-0012-5', kind: 'read', level: 4, concepts: ['window', 'lag', 'order-by'], title: 'The day-over-day dip',
      question: 'What is the change value on the row for 2026-03-04?',
      query: 'SELECT day, visits,\n       visits - LAG(visits) OVER (ORDER BY day) AS change\nFROM traffic\nORDER BY day', tables: [traffic],
      result: { columns: ['day', 'visits', 'change'], rows: [['2026-03-01', 100, null], ['2026-03-02', 110, 10], ['2026-03-03', 130, 20], ['2026-03-04', 120, -10], ['2026-03-05', 150, 30]] }, rule: 'find:2026-03-04:2', answer: -10, trap: 20,
      idea: 'LAG looks at the previous row in the window ORDER BY, here the previous day, not the previous id. The rows were stored out of date order, so 2026-03-04 is compared with 130 from 2026-03-03, giving -10. The first day has no previous row, so its change is NULL.' },
  ] },
  // ---- batch B3: authoring day A6 = pool day 6 (ramp 1-2-3-4-5, WRITE READ WRITE READ WRITE; every case is about counting the take honestly) ----
  { day: 6, flavour: 'Count the take, then count it again, honestly.', cases: [
    { id: 'sql-0013-1', kind: 'write', level: 1, concepts: ['trim', 'lower', 'distinct'], title: 'The name tangle',
      question: 'Which crews appear in the log? Names that differ only in capital letters or stray spaces at either end are the same crew. Show each crew once, in lower case with no stray spaces, named crew.',
      tables: [sightings], needAlias: ['crew'],
      reference: 'SELECT DISTINCT LOWER(TRIM(crew)) AS crew FROM sightings', alternatives: ['SELECT TRIM(LOWER(crew)) AS crew FROM sightings GROUP BY TRIM(LOWER(crew))'],
      mutants: ['SELECT DISTINCT crew FROM sightings', 'SELECT DISTINCT LOWER(crew) AS crew FROM sightings', 'SELECT DISTINCT TRIM(crew) AS crew FROM sightings', 'SELECT LOWER(TRIM(crew)) AS crew FROM sightings'],
      expected: { columns: ['crew'], rows: [['red'], ['blue'], ['green'], ['gold']] },
      idea: 'Text that looks the same to a person is different to a database: "Red", " red" and "red" are three values. Clean each value first (TRIM for the ends, LOWER for the case), then collapse repeats with DISTINCT. Cleaning only one of the two leaves duplicates behind.' },
    { id: 'sql-0013-2', kind: 'read', level: 2, concepts: ['union', 'union-all', 'count', 'subquery'], title: 'The two ledgers',
      question: 'What number does this query return in column n?',
      query: 'SELECT COUNT(*) AS n\nFROM (\n  SELECT name FROM north_crew\n  UNION\n  SELECT name FROM south_crew\n)', tables: [northCrew, southCrew],
      result: { columns: ['n'], rows: [[7]] }, rule: 'cell:0:0', answer: 7, trap: 9,
      idea: 'UNION stacks two lists and then drops repeated rows, so cy and dee are counted once: 5 + 4 - 2 = 7 names. UNION ALL keeps every row and would give 9. Pick UNION when "how many different" is the question, UNION ALL when every row counts.' },
    { id: 'sql-0013-3', kind: 'write', level: 3, concepts: ['percent-of-total', 'group-by', 'subquery', 'grand-total'], title: "Each crew's slice",
      question: 'What share of the whole take did each crew bring in? Show the crew and its share as a number between 0 and 1, named share.',
      tables: [takes], needAlias: ['share'],
      reference: 'SELECT crew, SUM(amount) * 1.0 / (SELECT SUM(amount) FROM takes) AS share FROM takes GROUP BY crew',
      alternatives: ['SELECT crew, SUM(amount) * 1.0 / SUM(SUM(amount)) OVER () AS share FROM takes GROUP BY crew', 'SELECT crew, CAST(SUM(amount) AS REAL) / (SELECT SUM(amount) FROM takes) AS share FROM takes GROUP BY crew'],
      mutants: ['SELECT crew, SUM(amount) / (SELECT SUM(amount) FROM takes) AS share FROM takes GROUP BY crew', 'SELECT crew, amount * 1.0 / (SELECT SUM(amount) FROM takes) AS share FROM takes', 'SELECT crew, SUM(amount) * 100.0 / (SELECT SUM(amount) FROM takes) AS share FROM takes GROUP BY crew',
        'SELECT crew, SUM(amount) * 1.0 / COUNT(*) AS share FROM takes GROUP BY crew'],
      expected: { columns: ['crew', 'share'], rows: [['blue', 0.3], ['green', 0.2], ['red', 0.5]] },
      idea: 'Divide by the grand total: a share is the crew total on top and the total of everyone below. Compute the grand total once, with a scalar subquery or SUM(SUM(amount)) OVER (), and divide the crew total by it. Dividing a single row by the grand total gives a slice of a row, not of a crew; and make one side a decimal first, or the result is rounded down to 0.' },
    { id: 'sql-0013-4', kind: 'read', level: 4, concepts: ['window', 'running-total', 'frame', 'ties'], title: 'The tied drop',
      question: 'What is the running value on the row labelled b?',
      query: 'SELECT label, day, amount,\n       SUM(amount) OVER (ORDER BY day) AS running\nFROM drops\nORDER BY label', tables: [drops],
      result: { columns: ['label', 'day', 'amount', 'running'], rows: [['a', '2026-03-01', 10, 10], ['b', '2026-03-02', 20, 35], ['c', '2026-03-02', 5, 35], ['d', '2026-03-03', 15, 50]] }, rule: 'find:b:3', answer: 35, trap: 30,
      idea: 'With only ORDER BY, the default frame runs up to the current row AND every row that ties with it on the ordering column. Drops b and c share a day, so both see 10 + 20 + 5 = 35, not 30 for b. To count row by row, add ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW, or order by a unique column.' },
    { id: 'sql-0013-5', kind: 'write', level: 5, concepts: ['cohort', 'retention', 'cte', 'left-join', 'count-distinct'], title: 'The ones who came back',
      question: "A customer's cohort is the month of their first purchase. For each cohort month, how many of its customers bought again in the month right after it? A customer counts once however many purchases they made that month. Every cohort month appears, with 0 where nobody came back. Show the cohort as year and month, for example 2026-01, named cohort, and the count named returned.",
      tables: [purchases], needAlias: ['cohort', 'returned'],
      reference: "WITH f AS (SELECT customer, MIN(substr(bought_on, 1, 7)) AS cohort FROM purchases GROUP BY customer) SELECT f.cohort AS cohort, COUNT(DISTINCT p.customer) AS returned FROM f LEFT JOIN purchases p ON p.customer = f.customer AND substr(p.bought_on, 1, 7) = strftime('%Y-%m', f.cohort || '-01', '+1 month') GROUP BY f.cohort",
      alternatives: ["WITH f AS (SELECT customer, MIN(substr(bought_on, 1, 7)) AS cohort FROM purchases GROUP BY customer) SELECT cohort, SUM(EXISTS (SELECT 1 FROM purchases p WHERE p.customer = f.customer AND substr(p.bought_on, 1, 7) = strftime('%Y-%m', f.cohort || '-01', '+1 month'))) AS returned FROM f GROUP BY cohort"],
      mutants: ["WITH f AS (SELECT customer, MIN(substr(bought_on, 1, 7)) AS cohort FROM purchases GROUP BY customer) SELECT f.cohort AS cohort, COUNT(*) AS returned FROM f LEFT JOIN purchases p ON p.customer = f.customer AND substr(p.bought_on, 1, 7) = strftime('%Y-%m', f.cohort || '-01', '+1 month') GROUP BY f.cohort",
        "WITH f AS (SELECT customer, MIN(substr(bought_on, 1, 7)) AS cohort FROM purchases GROUP BY customer) SELECT f.cohort AS cohort, COUNT(DISTINCT p.customer) AS returned FROM f JOIN purchases p ON p.customer = f.customer AND substr(p.bought_on, 1, 7) = strftime('%Y-%m', f.cohort || '-01', '+1 month') GROUP BY f.cohort",
        "WITH f AS (SELECT customer, MIN(substr(bought_on, 1, 7)) AS cohort FROM purchases GROUP BY customer) SELECT f.cohort AS cohort, COUNT(DISTINCT p.customer) AS returned FROM f LEFT JOIN purchases p ON p.customer = f.customer AND substr(p.bought_on, 1, 7) > f.cohort GROUP BY f.cohort",
        'SELECT substr(bought_on, 1, 7) AS cohort, COUNT(DISTINCT customer) AS returned FROM purchases GROUP BY substr(bought_on, 1, 7)'],
      expected: { columns: ['cohort', 'returned'], rows: [['2026-01', 2], ['2026-02', 2], ['2026-03', 0]] },
      idea: 'Retention is two steps: first fix each customer\'s cohort (the month of their first purchase), then look for a purchase exactly one month later. Join back to the purchases with a LEFT JOIN so a cohort nobody returned to still shows 0, and COUNT(DISTINCT customer) so a customer with two purchases that month counts once. "Any later month" is a different, looser question.' },
  ] },
  // ---- batch B3: authoring day A7 = pool day 7 (late push 2-3-3-4-5, READ WRITE READ WRITE READ; the last day) ----
  { day: 7, flavour: 'The last night. No easy doors.', cases: [
    { id: 'sql-0014-1', kind: 'read', level: 2, concepts: ['coalesce', 'null', 'sum'], title: 'The override',
      question: 'What number does this query return in column total?',
      query: 'SELECT SUM(COALESCE(override, base, 0)) AS total\nFROM rates', tables: [rates],
      result: { columns: ['total'], rows: [[310]] }, rule: 'cell:0:0', answer: 310, trap: 330,
      idea: 'COALESCE returns its first argument that is not NULL, so the order is the rule. Here the override wins over the base: 100 + 80 + 60 + 0 + 70 = 310. Swapping the order (base first) lets the old base beat the override on flint and gives 330.' },
    { id: 'sql-0014-2', kind: 'write', level: 3, concepts: ['case', 'bucketing', 'group-by', 'boundary'], title: 'The size bands',
      question: 'Sort the bids into bands by amount: small is under 50, medium is 50 up to 99, large is 100 or more. Show each band and how many bids fall in it, named band and n.',
      tables: [bids], needAlias: ['band', 'n'],
      reference: "SELECT CASE WHEN amount < 50 THEN 'small' WHEN amount < 100 THEN 'medium' ELSE 'large' END AS band, COUNT(*) AS n FROM bids GROUP BY CASE WHEN amount < 50 THEN 'small' WHEN amount < 100 THEN 'medium' ELSE 'large' END",
      alternatives: ["SELECT band, COUNT(*) AS n FROM (SELECT CASE WHEN amount >= 100 THEN 'large' WHEN amount >= 50 THEN 'medium' ELSE 'small' END AS band FROM bids) GROUP BY band"],
      mutants: ["SELECT CASE WHEN amount <= 50 THEN 'small' WHEN amount < 100 THEN 'medium' ELSE 'large' END AS band, COUNT(*) AS n FROM bids GROUP BY 1", "SELECT CASE WHEN amount < 50 THEN 'small' WHEN amount <= 100 THEN 'medium' ELSE 'large' END AS band, COUNT(*) AS n FROM bids GROUP BY 1",
        "SELECT CASE WHEN amount < 50 THEN 'small' WHEN amount < 99 THEN 'medium' ELSE 'large' END AS band, COUNT(*) AS n FROM bids GROUP BY 1", "SELECT CASE WHEN amount < 50 THEN 'small' WHEN amount < 100 THEN 'medium' ELSE 'large' END AS band, SUM(amount) AS n FROM bids GROUP BY 1"],
      expected: { columns: ['band', 'n'], rows: [['large', 2], ['medium', 4], ['small', 3]] },
      idea: 'CASE turns a number into a label, and the rows are checked top to bottom: the first WHEN that is true wins. Write each boundary exactly as the question words it: "under 50" is < 50, so 50 itself is medium; "100 or more" starts at 100. Then GROUP BY the same label and COUNT.' },
    { id: 'sql-0014-3', kind: 'read', level: 3, concepts: ['self-join', 'join', 'comparison', 'ties'], title: 'The boss problem',
      question: 'What number does this query return in column n?',
      query: 'SELECT COUNT(*) AS n\nFROM staff e\nJOIN staff b ON b.id = e.boss_id\nWHERE e.pay >= b.pay', tables: [staff],
      result: { columns: ['n'], rows: [[3]] }, rule: 'cell:0:0', answer: 3, trap: 2,
      idea: 'A self-join reads the same table twice under two names: e is the worker, b is that worker\'s boss, matched on boss_id. Ada and gus have no boss, so they drop out of the join. Of the five pairs left, cy, eli and dee earn at least their boss, and dee ties exactly with ben, so >= keeps dee where > would not.' },
    { id: 'sql-0014-4', kind: 'write', level: 4, concepts: ['dedup', 'row-number', 'window', 'earliest'], title: 'The first signup',
      question: 'Some people signed up more than once. For each email keep only the earliest signup (by created_at; no email has two signups at the same moment). Show id, email and created_at.',
      tables: [applicants],
      reference: 'SELECT id, email, created_at FROM (SELECT id, email, created_at, ROW_NUMBER() OVER (PARTITION BY email ORDER BY created_at) AS rn FROM applicants) AS r WHERE rn = 1',
      alternatives: ['SELECT id, email, created_at FROM applicants a WHERE created_at = (SELECT MIN(created_at) FROM applicants x WHERE x.email = a.email)',
        'SELECT a.id, a.email, a.created_at FROM applicants a JOIN (SELECT email, MIN(created_at) AS first FROM applicants GROUP BY email) m ON m.email = a.email AND m.first = a.created_at'],
      mutants: ['SELECT MIN(id) AS id, email, MIN(created_at) AS created_at FROM applicants GROUP BY email', 'SELECT id, email, created_at FROM (SELECT id, email, created_at, ROW_NUMBER() OVER (PARTITION BY email ORDER BY id) AS rn FROM applicants) AS r WHERE rn = 1',
        'SELECT id, email, created_at FROM (SELECT id, email, created_at, ROW_NUMBER() OVER (PARTITION BY email ORDER BY created_at DESC) AS rn FROM applicants) AS r WHERE rn = 1', 'SELECT id, email, created_at FROM (SELECT id, email, created_at, ROW_NUMBER() OVER (ORDER BY created_at) AS rn FROM applicants) AS r WHERE rn = 1'],
      expected: { columns: ['id', 'email', 'created_at'], rows: [[3, 'ada@x.io', '2026-03-02 08:30'], [2, 'ben@x.io', '2026-03-01 10:00'], [8, 'cy@x.io', '2026-03-03 16:10'], [7, 'dee@x.io', '2026-03-04 14:20']] },
      idea: 'First means first in time, not lowest id: the rows were saved out of order, so ada\'s earliest signup is id 3 and cy\'s is id 8. Number each email\'s rows by created_at (ROW_NUMBER with PARTITION BY email) and keep number 1. Taking MIN(id) per email picks the wrong row.' },
    { id: 'sql-0014-5', kind: 'read', level: 5, concepts: ['sessionization', 'window', 'lag', 'cte', 'boundary'], title: 'The night shift',
      question: 'What is the sessions value for ada?',
      query: 'WITH g AS (\n  SELECT user_name,\n         CASE WHEN minute - LAG(minute) OVER (PARTITION BY user_name ORDER BY minute) > 30\n              THEN 1 ELSE 0 END AS new_session\n  FROM clicks\n)\nSELECT user_name, 1 + SUM(new_session) AS sessions\nFROM g\nGROUP BY user_name\nORDER BY user_name', tables: [clicks],
      result: { columns: ['user_name', 'sessions'], rows: [['ada', 2], ['ben', 3], ['cy', 1]] }, rule: 'find:ada:1', answer: 2, trap: 3,
      idea: 'A new session starts when the gap to the previous click is MORE than 30 minutes. Sorted by minute, ada clicked at 0, 10, 40, 41 and 100: the gaps are 10, 30, 1 and 59, and only 59 is over 30, so there are two sessions. A gap of exactly 30 does not break a session, and the first click has no previous row, so its gap is NULL and counts as 0.' },
  ] },
  // ---- batch B4: authoring day A8 = pool day -2 (gentle 1-1-2-3-4, WRITE READ WRITE READ WRITE; a new player's first archive entry) ----
  { day: -2, flavour: 'New in town? Start with the front door.', cases: [
    { id: 'sql-0005-1', kind: 'write', level: 1, concepts: ['select', 'arithmetic', 'alias'], title: 'The door fee',
      question: 'Each pass is paid per day. Show every guest with the total cost of their pass (days times fee), the cost named total.',
      tables: [passes], needAlias: ['total'],
      reference: 'SELECT guest, days * fee AS total FROM passes',
      alternatives: ['SELECT guest, fee * days AS total FROM passes ORDER BY guest'],
      mutants: ['SELECT guest, days + fee AS total FROM passes', 'SELECT guest, fee AS total FROM passes', 'SELECT guest, days * fee AS total FROM passes WHERE days > 1'],
      expected: { columns: ['guest', 'total'], rows: [['ada', 30], ['ben', 25], ['cy', 30], ['dee', 40], ['eli', 48]] },
      idea: 'A column in the SELECT list does not have to exist in the table: you can calculate it for every row. Multiply days by fee and give the result a name with AS, so the answer column is called total. Adding the two numbers instead of multiplying is the easy slip.' },
    { id: 'sql-0005-2', kind: 'read', level: 1, concepts: ['count', 'distinct'], title: 'The doors in use',
      question: 'What number does this query return in column n?',
      query: 'SELECT COUNT(DISTINCT door) AS n\nFROM arrivals', tables: [arrivals],
      result: { columns: ['n'], rows: [[3]] }, rule: 'cell:0:0', answer: 3, trap: 8,
      idea: 'COUNT(DISTINCT door) counts each different door once, however many guests used it. The eight arrivals used three doors: front, side and back. Plain COUNT(door) would count every arrival and give 8.' },
    { id: 'sql-0005-3', kind: 'write', level: 2, concepts: ['where', 'in', 'between', 'boundary'], title: 'The lobby lockers',
      question: 'Show the id of every locker that is on floor 1 or floor 2 and has a rent from 10 to 20 (both ends included).',
      tables: [lockers],
      reference: 'SELECT id FROM lockers WHERE floor_no IN (1, 2) AND rent BETWEEN 10 AND 20',
      alternatives: ['SELECT id FROM lockers WHERE (floor_no = 1 OR floor_no = 2) AND rent >= 10 AND rent <= 20'],
      mutants: ['SELECT id FROM lockers WHERE floor_no IN (1, 2) AND rent > 10 AND rent < 20', 'SELECT id FROM lockers WHERE floor_no = 1 OR floor_no = 2 AND rent BETWEEN 10 AND 20',
        'SELECT id FROM lockers WHERE floor_no IN (1, 2) OR rent BETWEEN 10 AND 20', 'SELECT id FROM lockers WHERE floor_no IN (1, 2) AND rent BETWEEN 10 AND 19'],
      expected: { columns: ['id'], rows: [[1], [2], [4], [7]] },
      idea: 'Two conditions must both hold, so join them with AND. BETWEEN 10 AND 20 includes both 10 and 20, which is what "both ends included" asks for; > and < would drop the lockers that rent for exactly 10 or 20. If you write OR, wrap it in brackets, because AND is applied before OR.' },
    { id: 'sql-0005-4', kind: 'read', level: 3, concepts: ['group-by', 'having', 'where'], title: 'The busy doors',
      question: 'What is the n value for the door named side?',
      query: "SELECT door, COUNT(*) AS n\nFROM visits\nWHERE kind = 'guest'\nGROUP BY door\nHAVING COUNT(*) >= 3\nORDER BY door", tables: [visits],
      result: { columns: ['door', 'n'], rows: [['front', 3], ['side', 3]] }, rule: 'find:side:1', answer: 3, trap: 4,
      idea: 'The steps run in order: WHERE keeps only the guest visits, GROUP BY makes one row per door, then HAVING keeps the doors with at least three of them. Side has 3 guest visits (a fourth was a courier, which WHERE already removed), so n is 3, not 4. Back has only 2 guest visits and is filtered out by HAVING.' },
    { id: 'sql-0005-5', kind: 'write', level: 4, concepts: ['group-by', 'having', 'count-distinct', 'both-conditions'], title: 'The two-night guests',
      question: 'Which guests came on both 2026-04-01 and 2026-04-02? Show each such guest once, in a column named guest. Visits on other days do not matter, and a guest who came twice on the same day came on only one of the two days.',
      tables: [doorLog], needAlias: ['guest'],
      reference: "SELECT guest FROM door_log WHERE day IN ('2026-04-01', '2026-04-02') GROUP BY guest HAVING COUNT(DISTINCT day) = 2",
      alternatives: ["SELECT guest FROM door_log WHERE day = '2026-04-01' INTERSECT SELECT guest FROM door_log WHERE day = '2026-04-02'",
        "SELECT DISTINCT a.guest FROM door_log a JOIN door_log b ON b.guest = a.guest WHERE a.day = '2026-04-01' AND b.day = '2026-04-02'"],
      mutants: ["SELECT guest FROM door_log WHERE day IN ('2026-04-01', '2026-04-02') GROUP BY guest HAVING COUNT(*) = 2", "SELECT DISTINCT guest FROM door_log WHERE day IN ('2026-04-01', '2026-04-02')",
        'SELECT guest FROM door_log GROUP BY guest HAVING COUNT(DISTINCT day) = 2', "SELECT guest FROM door_log WHERE day IN ('2026-04-01', '2026-04-02') GROUP BY guest HAVING COUNT(DISTINCT day) >= 1"],
      expected: { columns: ['guest'], rows: [['ada'], ['dee']] },
      idea: 'Keep only the two days with WHERE, group by guest, and ask HAVING for exactly 2 DIFFERENT days: COUNT(DISTINCT day) = 2. COUNT(*) = 2 is the trap: ben came twice on the same day and would pass. Without the WHERE, eli (days 04-01 and 04-03) would also have two different days.' },
  ] },
  // ---- batch B4: authoring day A9 = pool day -1 (gentle 1-1-2-3-4, READ WRITE READ WRITE READ; one more warm-up) ----
  { day: -1, flavour: 'One more warm-up before the real job.', cases: [
    { id: 'sql-0006-1', kind: 'read', level: 1, concepts: ['order-by', 'limit'], title: 'The top shelf',
      question: 'What is the price on the last row of the result?',
      query: 'SELECT item, price\nFROM gear\nORDER BY price DESC\nLIMIT 3', tables: [gear],
      result: { columns: ['item', 'price'], rows: [['drill', 120], ['lockpick', 60], ['mask', 55]] }, rule: 'cell:2:1', answer: 55, trap: 120,
      idea: 'ORDER BY price DESC puts the dearest first, and LIMIT 3 keeps only the first three rows: drill 120, lockpick 60 and mask 55. The question asks about the last of those three rows, so the answer is 55, not the top price 120.' },
    { id: 'sql-0006-2', kind: 'write', level: 1, concepts: ['min', 'max', 'aggregate'], title: 'The price range',
      question: 'Show the lowest price and the highest price in the gear list, named lowest and highest.',
      tables: [gear], needAlias: ['lowest', 'highest'],
      reference: 'SELECT MIN(price) AS lowest, MAX(price) AS highest FROM gear',
      alternatives: ['SELECT (SELECT price FROM gear ORDER BY price LIMIT 1) AS lowest, (SELECT price FROM gear ORDER BY price DESC LIMIT 1) AS highest'],
      mutants: ['SELECT MAX(price) AS lowest, MIN(price) AS highest FROM gear', 'SELECT MIN(price) AS lowest, SUM(price) AS highest FROM gear', 'SELECT MIN(price) AS lowest, MAX(price) AS highest FROM gear WHERE price > 5'],
      expected: { columns: ['lowest', 'highest'], rows: [[5, 120]] },
      idea: 'MIN and MAX each collapse a whole column into one number, so one query with no GROUP BY returns a single row. Name them with AS exactly as the question says, and keep them the right way round: lowest is MIN, highest is MAX.' },
    { id: 'sql-0006-3', kind: 'read', level: 2, concepts: ['dates', 'julianday', 'days-between'], title: 'The nights stayed',
      question: 'What is the nights value for cy?',
      query: "SELECT guest, CAST(julianday(check_out) - julianday(check_in) AS INTEGER) AS nights\nFROM stays\nORDER BY guest", tables: [stays],
      result: { columns: ['guest', 'nights'], rows: [['ada', 3], ['ben', 1], ['cy', 6]] }, rule: 'find:cy:1', answer: 6, trap: 7,
      idea: 'julianday turns a date into a day number, so subtracting two of them gives the days between. Cy arrives on 27 March and leaves on 2 April: 4 more days to reach 31 March, then 2 more, so 6 nights. Counting both the arrival and the departure date would give 7.' },
    { id: 'sql-0006-4', kind: 'write', level: 3, concepts: ['join', 'where', 'alias'], title: 'The crew behind each job',
      question: 'Show each heist with the name of its crew, but only heists with loot of 100 or more. Name the columns heist and crew.',
      tables: [heists, crewNames], needAlias: ['heist', 'crew'],
      reference: 'SELECT h.name AS heist, c.name AS crew FROM heists h JOIN crews c ON c.id = h.crew_id WHERE h.loot >= 100',
      alternatives: ['SELECT h.name AS heist, c.name AS crew FROM crews c JOIN heists h ON h.crew_id = c.id WHERE h.loot >= 100 ORDER BY h.name'],
      mutants: ['SELECT h.name AS heist, c.name AS crew FROM heists h JOIN crews c ON c.id = h.crew_id WHERE h.loot > 100', 'SELECT h.name AS heist, c.name AS crew FROM heists h JOIN crews c ON c.id = h.id WHERE h.loot >= 100',
        'SELECT h.name AS heist, c.name AS crew FROM heists h JOIN crews c ON c.id = h.crew_id', 'SELECT h.name AS heist, h.name AS crew FROM heists h JOIN crews c ON c.id = h.crew_id WHERE h.loot >= 100'],
      expected: { columns: ['heist', 'crew'], rows: [['bank', 'red'], ['depot', 'blue'], ['gala', 'green'], ['vault', 'red']] },
      idea: 'A join lines up each heist with its crew through crew_id = crews.id. Both tables have a column called name, so put a short table name in front (h.name, c.name) and rename each with AS. "100 or more" means >= 100, which keeps gala at exactly 100.' },
    { id: 'sql-0006-5', kind: 'read', level: 4, concepts: ['window', 'rank', 'dense-rank', 'ties'], title: 'The tied scores',
      question: 'What is the pos value for dee?',
      query: 'SELECT player, pts,\n       RANK() OVER (ORDER BY pts DESC) AS pos\nFROM scores\nORDER BY pts DESC, player', tables: [scores],
      result: { columns: ['player', 'pts', 'pos'], rows: [['ada', 90, 1], ['ben', 85, 2], ['cy', 85, 2], ['dee', 80, 4], ['eli', 70, 5]] }, rule: 'find:dee:2', answer: 4, trap: 3,
      idea: 'RANK gives tied rows the same position and then skips: ben and cy share position 2, so the next player, dee, is at position 4, not 3. DENSE_RANK would not skip and would give dee 3. Use RANK when a tie should use up the places behind it, and DENSE_RANK when it should not.' },
  ] },
];

// ---- S17 (Daniel, 2026-11-30): two cases a day from day 5. Days -2 to 4 were played with five cases and stay as authored. The 15 unplayed cases of the old
// days 5, 6 and 7 are re-packed: slot 1 EASIER (level 3 or less), slot 2 HARDER (level 4 or 5), the kinds alternate across days. Case ids do not change.
// Five cases were left over (the old pool had five easy, five middle and five hard; only five are hard); they waited in RESERVE and are scheduled on days 10 to 12 by the spread below.
// dev/make-cases.mjs still writes the concept tags of any unscheduled case to tools/reserve-concepts.json so a lesson cannot spoil them.
// ---- Spread (Daniel, 2026-11-30): "just 2 cases per day so you can spread out the backlog we have over more days". The five reserve cases are scheduled on days 10 to 12
// (easier first, the second case always a higher level) and seven NEW cases (sql-0015-1 to sql-0016-2) carry the pool to day 15 = 2026-12-11. The reserve is empty.
// Tags are honest: sql-0015-3 (day 13) uses ROW_NUMBER, a WITH query and date arithmetic, sql-0016-2 (day 15) a WITH query and a ROWS BETWEEN frame, so they carry those tags and the build guard dates the lessons teaching them after day 15 (tools/site-content.mjs). The other five use topics no lesson teaches.
const buys = T('buys', [['id', 'INTEGER'], ['customer', 'TEXT'], ['item', 'TEXT']], [
  [1, 'ada', 'rope'], [2, 'ada', 'torch'], [3, 'ben', 'rope'], [4, 'ben', 'torch'], [5, 'ben', 'drill'], [6, 'cy', 'rope'], [7, 'cy', 'rope'], [8, 'dee', 'torch'],
  [9, 'dee', 'mask'], [10, 'eli', 'rope'], [11, 'eli', 'torch'], [12, 'eli', 'tape'], [13, 'fay', 'drill'], [14, 'gus', 'rope'], [15, 'gus', 'torch'], [16, 'gus', 'torch']]);
const calls = T('calls', [['id', 'INTEGER'], ['agent', 'TEXT'], ['priority', 'TEXT'], ['minutes', 'INTEGER']], [
  [1, 'ann', 'urgent', 10], [2, 'ann', 'normal', 30], [3, 'bob', 'normal', 20], [4, 'bob', 'urgent', 20], [5, 'cy', 'normal', 40], [6, 'cy', 'normal', 10], [7, 'dee', 'urgent', 30], [8, 'dee', 'normal', 20]]);
const checkins = T('checkins', [['id', 'INTEGER'], ['member', 'TEXT'], ['day', 'TEXT']], [
  [1, 'ada', '2026-03-01'], [2, 'ben', '2026-03-04'], [3, 'ada', '2026-03-02'], [4, 'cy', '2026-03-03'], [5, 'dee', '2026-03-01'], [6, 'ben', '2026-03-02'],
  [7, 'ben', '2026-03-05'], [8, 'dee', '2026-03-02'], [9, 'ben', '2026-03-06'], [10, 'ben', '2026-03-07'], [11, 'ben', '2026-03-09']]);
const supportTickets = T('support_tickets', [['id', 'INTEGER'], ['opened_at', 'TEXT']], [
  [1, '2026-03-02 09:05'], [2, '2026-03-02 09:50'], [3, '2026-03-03 09:15'], [4, '2026-03-02 10:20'], [5, '2026-03-03 10:45'], [6, '2026-03-04 14:00'],
  [7, '2026-03-04 16:30'], [8, '2026-03-05 16:59'], [9, '2026-03-05 09:00'], [10, '2026-03-06 17:10'], [11, '2026-03-06 16:05']]);
const reps = T('reps', [['id', 'INTEGER'], ['name', 'TEXT'], ['region', 'TEXT'], ['sales', 'INTEGER']], [
  [1, 'ada', 'north', 910], [2, 'ben', 'north', 450], [3, 'cy', 'north', 780], [4, 'dee', 'north', 620], [5, 'eli', 'north', 300], [6, 'fay', 'north', 880],
  [7, 'gus', 'south', 150], [8, 'hal', 'south', 540], [9, 'ivy', 'south', 700], [10, 'jo', 'south', 260], [11, 'kim', 'south', 820]]);
const workshops = T('workshops', [['id', 'INTEGER'], ['title', 'TEXT']], [[1, 'pivot tables'], [2, 'dashboards'], [3, 'forecasting'], [4, 'data cleaning'], [5, 'charts']]);
const seats = T('seats', [['id', 'INTEGER'], ['workshop_id', 'INTEGER'], ['attendee', 'TEXT']], [
  [1, 1, 'ada'], [2, 1, 'ben'], [3, 1, 'cy'], [4, 2, 'dee'], [5, 2, 'eli'], [6, 4, 'fay']]);
const quotes = T('quotes', [['id', 'INTEGER'], ['product', 'TEXT'], ['quoted_on', 'TEXT'], ['price', 'INTEGER']], [
  [1, 'bolt', '2026-03-02', 140], [2, 'nut', '2026-03-01', 50], [3, 'bolt', '2026-03-01', 100], [4, 'washer', '2026-03-02', 80], [5, 'bolt', '2026-03-04', 120],
  [6, 'nut', '2026-03-03', 70], [7, 'washer', '2026-03-01', 30], [8, 'bolt', '2026-03-03', 90], [9, 'nut', '2026-03-02', 40]]);

const NEW_CASES = [
  { id: 'sql-0015-1', kind: 'write', level: 4, concepts: ['set-operations', 'intersect', 'except'], title: 'The full kit',
    question: 'Which customers bought both rope and a torch, but never a drill? Show each such customer once, in a column named customer.',
    tables: [buys], needAlias: ['customer'],
    reference: "SELECT customer FROM buys WHERE item = 'rope' INTERSECT SELECT customer FROM buys WHERE item = 'torch' EXCEPT SELECT customer FROM buys WHERE item = 'drill'",
    alternatives: ["SELECT customer FROM buys GROUP BY customer HAVING SUM(item = 'rope') > 0 AND SUM(item = 'torch') > 0 AND SUM(item = 'drill') = 0",
      "SELECT customer FROM buys WHERE item IN ('rope', 'torch') AND customer NOT IN (SELECT customer FROM buys WHERE item = 'drill') GROUP BY customer HAVING COUNT(DISTINCT item) = 2",
      "SELECT customer FROM buys WHERE item = 'rope' EXCEPT SELECT customer FROM buys WHERE item = 'drill' INTERSECT SELECT customer FROM buys WHERE item = 'torch'"],
    mutants: ["SELECT customer FROM buys WHERE item = 'rope' INTERSECT SELECT customer FROM buys WHERE item = 'torch'",
      "SELECT customer FROM buys WHERE item = 'rope' UNION SELECT customer FROM buys WHERE item = 'torch' EXCEPT SELECT customer FROM buys WHERE item = 'drill'",
      "SELECT customer FROM buys WHERE item IN ('rope', 'torch') GROUP BY customer HAVING COUNT(*) = 2",
      "SELECT customer FROM buys WHERE item = 'rope' INTERSECT SELECT customer FROM buys WHERE item != 'drill'"],
    expected: { columns: ['customer'], rows: [['ada'], ['eli'], ['gus']] },
    idea: 'INTERSECT keeps the customers found in both lists (rope and torch), and EXCEPT then removes the ones found in the drill list. Set operations also remove duplicates, so cy (rope twice) and gus (torch twice) appear at most once. Counting rows instead (HAVING COUNT(*) = 2) is the trap: cy bought rope twice and would pass without ever buying a torch. Ben has rope and torch but also a drill, so EXCEPT drops him.' },
  { id: 'sql-0015-2', kind: 'write', level: 2, concepts: ['conditional-aggregation', 'case', 'avg', 'null-else'], title: 'Urgent minutes',
    question: 'How long do calls take? Show the average minutes of the urgent calls and the average minutes of all calls, named urgent_avg and all_avg.',
    tables: [calls], needAlias: ['urgent_avg', 'all_avg'],
    reference: "SELECT AVG(CASE WHEN priority = 'urgent' THEN minutes END) AS urgent_avg, AVG(minutes) AS all_avg FROM calls",
    alternatives: ["SELECT (SELECT AVG(minutes) FROM calls WHERE priority = 'urgent') AS urgent_avg, AVG(minutes) AS all_avg FROM calls",
      "SELECT SUM(CASE WHEN priority = 'urgent' THEN minutes END) * 1.0 / COUNT(CASE WHEN priority = 'urgent' THEN 1 END) AS urgent_avg, AVG(minutes) AS all_avg FROM calls"],
    mutants: ["SELECT AVG(CASE WHEN priority = 'urgent' THEN minutes ELSE 0 END) AS urgent_avg, AVG(minutes) AS all_avg FROM calls",
      "SELECT AVG(minutes) AS urgent_avg, AVG(minutes) AS all_avg FROM calls WHERE priority = 'urgent'",
      "SELECT AVG(minutes) AS urgent_avg, AVG(CASE WHEN priority = 'urgent' THEN minutes END) AS all_avg FROM calls",
      "SELECT SUM(CASE WHEN priority = 'urgent' THEN minutes END) / COUNT(*) AS urgent_avg, AVG(minutes) AS all_avg FROM calls"],
    expected: { columns: ['urgent_avg', 'all_avg'], rows: [[20, 22.5]] },
    idea: 'A CASE with no ELSE gives a missing value for the rows that do not match, and AVG skips missing values, so AVG(CASE WHEN priority = \'urgent\' THEN minutes END) averages only the three urgent calls: (10 + 20 + 30) / 3 = 20. Writing ELSE 0 is the trap: the five other calls then count as zero minutes and drag the average down to 7.5.' },
  { id: 'sql-0015-3', kind: 'read', level: 4, concepts: ['gaps-and-islands', 'streak', 'window', 'row-number', 'cte', 'dates'], title: 'The longest streak',
    question: 'What is the longest value for ben?',
    query: "WITH d AS (\n  SELECT member, day,\n         date(day, '-' || ROW_NUMBER() OVER (PARTITION BY member ORDER BY day) || ' days') AS grp\n  FROM checkins\n),\nstreaks AS (\n  SELECT member, grp, COUNT(*) AS n\n  FROM d\n  GROUP BY member, grp\n)\nSELECT member, MAX(n) AS longest\nFROM streaks\nGROUP BY member\nORDER BY member", tables: [checkins],
    result: { columns: ['member', 'longest'], rows: [['ada', 2], ['ben', 4], ['cy', 1], ['dee', 2]] }, rule: 'find:ben:1', answer: 4, trap: 6,
    idea: 'Number each member\'s check-in days 1, 2, 3 in date order and subtract that number of days from the date. Days in an unbroken run all land on the same date; a gap makes the date jump to a new group. Ben\'s days are 2, 4, 5, 6, 7 and 9 March: 4 to 7 share one group (4 days), while the 2nd and the 9th stand alone. So the longest streak is 4, not his 6 check-ins in all.' },
  { id: 'sql-0015-4', kind: 'read', level: 2, concepts: ['group-by-alias', 'having-alias', 'group-by'], title: 'The busy hours',
    question: 'What is the n value for hour 09?',
    query: "SELECT strftime('%H', opened_at) AS hour, COUNT(*) AS n\nFROM support_tickets\nWHERE opened_at >= '2026-03-03'\nGROUP BY hour\nHAVING n >= 2\nORDER BY hour", tables: [supportTickets],
    result: { columns: ['hour', 'n'], rows: [['09', 2], ['16', 3]] }, rule: 'find:09:1', answer: 2, trap: 4,
    idea: 'SQLite lets GROUP BY and HAVING use the names from the SELECT list (hour and n); other databases may refuse that. The order is: WHERE first drops everything before 3 March (three tickets, two of them from the 09 hour), then GROUP BY hour counts what is left. Hour 09 has 2 tickets from 3 March on (4 over all days, which is the trap), hour 10 has only 1 and is cut by HAVING.' },
  { id: 'sql-0015-5', kind: 'write', level: 4, concepts: ['ntile', 'window', 'partition', 'quantile'], title: 'The top slice',
    question: 'Within each region, rank the reps by sales from highest to lowest and cut each region\'s list into four groups of as equal size as possible, with any extra reps going to the earlier groups (6 reps make groups of 2, 2, 1 and 1; 5 reps make 2, 1, 1 and 1). Show the region and name of every rep in the first group of their region.',
    tables: [reps],
    reference: 'SELECT region, name FROM (SELECT region, name, NTILE(4) OVER (PARTITION BY region ORDER BY sales DESC) AS q FROM reps) WHERE q = 1',
    alternatives: ['SELECT region, name FROM (SELECT region, name, ROW_NUMBER() OVER (PARTITION BY region ORDER BY sales DESC) AS rn, COUNT(*) OVER (PARTITION BY region) AS c FROM reps) WHERE rn <= (c + 3) / 4',
      'SELECT r.region, r.name FROM reps r WHERE (SELECT COUNT(*) FROM reps x WHERE x.region = r.region AND x.sales > r.sales) < (SELECT (COUNT(*) + 3) / 4 FROM reps y WHERE y.region = r.region)'],
    mutants: ['SELECT region, name FROM (SELECT region, name, NTILE(4) OVER (ORDER BY sales DESC) AS q FROM reps) WHERE q = 1',
      'SELECT region, name FROM (SELECT region, name, NTILE(4) OVER (PARTITION BY region ORDER BY sales) AS q FROM reps) WHERE q = 1',
      'SELECT region, name FROM (SELECT region, name, NTILE(4) OVER (PARTITION BY region ORDER BY sales DESC) AS q FROM reps) WHERE q <= 2',
      'SELECT region, name FROM (SELECT region, name, ROW_NUMBER() OVER (PARTITION BY region ORDER BY sales DESC) AS rn, COUNT(*) OVER (PARTITION BY region) AS c FROM reps) WHERE rn <= c / 4'],
    expected: { columns: ['region', 'name'], rows: [['north', 'ada'], ['north', 'fay'], ['south', 'kim'], ['south', 'ivy']] },
    idea: 'NTILE(4) cuts each partition into four groups and hands the extra rows to the earlier groups, so 6 north reps make groups of 2, 2, 1, 1 and 5 south reps make 2, 1, 1, 1: the first group has two reps in both regions. PARTITION BY region cuts each region on its own; without it the 11 reps are cut together (3, 3, 3, 2) and ivy drops out. Taking a quarter by integer division (6 / 4 = 1) would keep only one rep per region.' },
  { id: 'sql-0016-1', kind: 'write', level: 2, concepts: ['left-join', 'count', 'zero-rows'], title: 'The empty workshops',
    question: 'Show every workshop with the number of people seated in it, named attendees. A workshop nobody joined must still appear, with 0.',
    tables: [workshops, seats], needAlias: ['attendees'],
    reference: 'SELECT w.title, COUNT(s.id) AS attendees FROM workshops w LEFT JOIN seats s ON s.workshop_id = w.id GROUP BY w.id',
    alternatives: ['SELECT w.title, COUNT(s.id) AS attendees FROM workshops w LEFT JOIN seats s ON s.workshop_id = w.id GROUP BY w.title',
      'SELECT w.title, (SELECT COUNT(*) FROM seats s WHERE s.workshop_id = w.id) AS attendees FROM workshops w'],
    mutants: ['SELECT w.title, COUNT(s.id) AS attendees FROM workshops w JOIN seats s ON s.workshop_id = w.id GROUP BY w.id',
      'SELECT w.title, COUNT(*) AS attendees FROM workshops w LEFT JOIN seats s ON s.workshop_id = w.id GROUP BY w.id',
      'SELECT w.title, COUNT(s.id) AS attendees FROM workshops w LEFT JOIN seats s ON s.workshop_id = w.id WHERE s.attendee IS NOT NULL GROUP BY w.id'],
    expected: { columns: ['title', 'attendees'], rows: [['pivot tables', 3], ['dashboards', 2], ['forecasting', 0], ['data cleaning', 1], ['charts', 0]] },
    idea: 'A LEFT JOIN keeps every workshop, matched or not. For a workshop with no seats the seat columns are missing, and COUNT(s.id) skips missing values, so it gives 0. COUNT(*) is the trap: it counts the single joined row, so empty workshops show 1. An inner JOIN, or a WHERE on the seat side, throws the empty workshops away entirely.' },
  { id: 'sql-0016-2', kind: 'read', level: 5, concepts: ['last-value', 'window', 'default-frame', 'partition', 'cte', 'frame'], title: 'The last price',
    question: 'What is the gap value for bolt?',
    query: 'WITH q AS (\n  SELECT product, price,\n         LAST_VALUE(price) OVER (PARTITION BY product ORDER BY quoted_on) AS last_default,\n         LAST_VALUE(price) OVER (PARTITION BY product ORDER BY quoted_on\n                                 ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS last_full\n  FROM quotes\n)\nSELECT product, SUM(last_full - last_default) AS gap\nFROM q\nGROUP BY product\nORDER BY product', tables: [quotes],
    result: { columns: ['product', 'gap'], rows: [['bolt', 30], ['nut', 50], ['washer', 50]] }, rule: 'find:bolt:1', answer: 30, trap: 0,
    idea: 'With ORDER BY and no frame, a window runs from the first row up to the current row, so LAST_VALUE returns the current row\'s own price. With the full frame it returns the true last price. Bolt\'s prices by date are 100, 140, 90, 120: last_full is 120 on every row, last_default is the row\'s own price, and the differences are 20, -20, 30 and 0, which add up to 30. Assuming both columns hold the same value would give 0.' },
];

const BY_ID = new Map([...SOURCE_DAYS.flatMap((d) => d.cases), ...NEW_CASES].map((c) => [c.id, c]));
const caseOf = (id) => { const c = BY_ID.get(id); if (!c) throw new Error('no such case ' + id); return c; };
const REPACK = [
  { day: 5, flavour: 'Every night leaves a gap. Find it.', ids: ['sql-0013-1', 'sql-0012-5'] },
  { day: 6, flavour: 'Blanks hide in plain sight. So do the twins.', ids: ['sql-0014-1', 'sql-0014-4'] },
  { day: 7, flavour: 'Count the take, then count it again, honestly.', ids: ['sql-0012-2', 'sql-0013-4'] },
  { day: 8, flavour: 'Who came back? Follow the crew to the next night.', ids: ['sql-0014-3', 'sql-0013-5'] },
  { day: 9, flavour: 'Clocks drift. Midnight is a matter of opinion.', ids: ['sql-0012-4', 'sql-0014-5'] },
];
const SPREAD = [
  { day: 10, flavour: 'Names slip, bands blur. Draw the line with care.', ids: ['sql-0012-1', 'sql-0014-2'] },
  { day: 11, flavour: 'Two ledgers, one total. Check the books twice.', ids: ['sql-0013-2', 'sql-0013-3'] },
  { day: 12, flavour: 'The middle is not always where you left it.', ids: ['sql-0012-3', 'sql-0015-1'] },
  { day: 13, flavour: 'Streaks end quietly. Count the days that held.', ids: ['sql-0015-2', 'sql-0015-3'] },
  { day: 14, flavour: 'Same hour, different day. Cut the list in four.', ids: ['sql-0015-4', 'sql-0015-5'] },
  { day: 15, flavour: 'Empty rooms still count. So does the last word.', ids: ['sql-0016-1', 'sql-0016-2'] },
];
export const DAYS = [...SOURCE_DAYS.filter((d) => d.day < 5), ...[...REPACK, ...SPREAD].map((r) => ({ day: r.day, flavour: r.flavour, cases: r.ids.map(caseOf) }))];
export const RESERVE = []; // empty since the spread: all five old reserve cases are on days 10 to 12. The lesson guard and tools/reserve-concepts.json stay for the next overflow.
