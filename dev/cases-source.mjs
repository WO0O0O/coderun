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
];
