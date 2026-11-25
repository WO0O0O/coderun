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

// READ answer rules: 'rowcount', 'cell:r:c', 'find:<first column value>:<column index>', 'max:<column index>'.
export function readAnswer(c, res) {
  const [k, a, b] = c.rule.split(':');
  if (k === 'rowcount') return res.rows.length;
  if (k === 'cell') return res.rows[Number(a)][Number(b)];
  if (k === 'find') return res.rows.find((r) => r[0] === a)[Number(b)];
  if (k === 'max') return Math.max(...res.rows.map((r) => r[Number(a)]));
  throw new Error('unknown rule ' + c.rule);
}

export const DAYS = [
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
];
