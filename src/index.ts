import { z } from 'zod';
import { IN_SCOPE, audit, body, createApp, fail, insertRows, limit, newCode, scope, type Board, type Ctx } from './core.ts';
import { DUPLICATE_RADIUS, KINDS, MAP, STATUS, canMove, nearest, nextSteps, priority, type Kind, type Status } from './domain.ts';

type Report = { id: number; kind: Kind; x: number; y: number; status: Status; votes: number; mine: number; created_at: number };
const HOUR = 3_600_000;

const app = createApp({
  tables: ['votes', 'reports'],
  seed: ({ DB }) => {
    const now = Date.now();
    const places: [Kind, number, number, Status, number, number][] = [
      ['road', 205, 150, 'received', 50, 12], ['light', 330, 95, 'assigned', 30, 5], ['water', 150, 420, 'received', 4, 21], ['waste', 300, 520, 'fixed', 90, 8],
      ['road', 705, 130, 'assigned', 70, 17], ['light', 860, 240, 'received', 26, 3], ['waste', 770, 380, 'received', 110, 9], ['tree', 640, 510, 'received', 7, 6],
      ['water', 890, 520, 'assigned', 12, 14], ['road', 250, 300, 'fixed', 160, 25], ['light', 720, 260, 'fixed', 140, 4], ['tree', 90, 260, 'fixed', 60, 2]];
    return [
      insertRows(DB, 'reports', ['id', 'code', 'owner', 'kind', 'x', 'y', 'status', 'created_at', 'updated_at'],
        places.map(([kind, x, y, status, hours], i) => [i + 1, newCode(), '', kind, x, y, status, now - hours * HOUR, now - (hours * HOUR) / 3])),
      insertRows(DB, 'votes', ['report_id', 'voter'], places.flatMap(([, , , , , votes], i) => Array.from({ length: votes }, (_, v) => [i + 1, `sample-${v}`])))];
  },
});

const list = async (c: Ctx, where = '1 = 1') => (await c.env.DB.prepare(
  `SELECT id, kind, x, y, status, created_at, owner = ?1 AS mine, (SELECT COUNT(*) FROM votes WHERE report_id = reports.id) AS votes
   FROM reports WHERE status != 'rejected' AND ${where} ORDER BY created_at DESC LIMIT 200`).bind(c.get('owner')).all<Report>()).results;

app.get('/reports', async c => {
  const reports = await list(c);
  return c.json({ kinds: KINDS, statuses: STATUS, map: MAP, reports: reports.map(r => ({ ...r, mine: !!r.mine })) });
});

app.post('/reports', async c => {
  await limit(c, 'reports', 8, 600);
  const input = await body(c, z.object({
    kind: z.enum(Object.keys(KINDS) as [Kind, ...Kind[]], 'اختر نوع المشكلة'),
    x: z.coerce.number('حدد المكان على الخريطة').min(0).max(MAP.width), y: z.coerce.number('حدد المكان على الخريطة').min(0).max(MAP.height),
    note: z.string().trim().max(300, 'اختصر الوصف إلى 300 حرف').default(''), force: z.boolean().default(false),
  }));
  const x = Math.round(input.x), y = Math.round(input.y);
  if (!input.force) {
    const { results } = await c.env.DB.prepare(`SELECT id, x, y FROM reports WHERE kind = ? AND status IN ('received', 'assigned') AND x BETWEEN ? AND ? LIMIT 100`)
      .bind(input.kind, x - DUPLICATE_RADIUS, x + DUPLICATE_RADIUS).all<{ id: number; x: number; y: number }>();
    const same = nearest({ x, y }, results);
    if (same) return c.json({ error: 'يوجد بلاغ مشابه قريب من هذا المكان', duplicate: same.id }, 409);
  }
  const code = newCode(), now = Date.now();
  await c.env.DB.prepare('INSERT INTO reports (code, owner, kind, x, y, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(code, c.get('owner'), input.kind, x, y, input.note, now, now).run();
  await audit(c, 'بلاغ جديد', code, 'public');
  return c.json({ code }, 201);
});

app.post('/reports/:id/vote', async c => {
  await limit(c, 'votes', 40, 600);
  const id = Number(c.req.param('id'));
  const result = await c.env.DB.prepare(`INSERT OR IGNORE INTO votes (report_id, voter) SELECT id, ?2 FROM reports WHERE id = ?1 AND status IN ('received', 'assigned')`).bind(id, c.get('owner')).run();
  if (!result.meta.changes) fail(409, 'أكدت هذا البلاغ من قبل، أو أنه أُغلق');
  const votes = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM votes WHERE report_id = ?').bind(id).first<{ n: number }>();
  return c.json({ votes: votes?.n ?? 0 });
});

app.get('/track/:code', async c => {
  await limit(c, 'track', 60, 60);
  const row = await c.env.DB.prepare('SELECT id, kind, status, updated_at FROM reports WHERE code = ?').bind(c.req.param('code').toUpperCase()).first<{ id: number; kind: Kind; status: Status; updated_at: number }>();
  if (!row) return fail(404, 'لا يوجد بلاغ بهذا الرمز');
  return c.json({ id: row.id, kind: KINDS[row.kind], status: row.status, label: STATUS[row.status], updated: row.updated_at });
});

app.get('/staff/board', async c => {
  const { results } = await c.env.DB.prepare(`SELECT id, kind, x, y, note, status, created_at, (SELECT COUNT(*) FROM votes WHERE report_id = reports.id) AS votes
    FROM reports WHERE status IN ('received', 'assigned') AND ${IN_SCOPE} LIMIT 200`).bind(scope(c)).all<Report & { note: string }>();
  const fixed = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM reports WHERE status = 'fixed'`).first<{ n: number }>();
  const rows = results.map(r => ({ ...r, score: priority(r.kind, r.votes, (Date.now() - r.created_at) / (24 * HOUR)) })).sort((a, b) => b.score - a.score);
  const verbs: Record<Status, string> = { received: '', assigned: 'أرسل فرقة', fixed: 'أُصلح', rejected: 'غير صالح' };
  return c.json<Board>({
    stats: [{ label: 'بلاغ مفتوح', value: rows.length }, { label: 'فرقة في الميدان', value: rows.filter(r => r.status === 'assigned').length }, { label: 'أُصلحت', value: fixed?.n ?? 0 }],
    columns: ['الأولوية', 'المشكلة', 'الموقع', 'الحالة', 'تأكيدات', 'الوصف'],
    rows: rows.map(r => ({
      cells: [r.score.toFixed(1), KINDS[r.kind], `${r.x}، ${r.y}`, STATUS[r.status], r.votes, r.note],
      tone: r.status === 'assigned' ? 'good' as const : r.score > 11 ? 'bad' as const : 'warn' as const,
      actions: nextSteps(r.status).map(to => ({ label: verbs[to], path: `/staff/reports/${r.id}`, body: { to } })),
    })),
  });
});

app.post('/staff/reports/:id', async c => {
  const { to } = await body(c, z.object({ to: z.enum(['assigned', 'fixed', 'rejected']) }));
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare(`SELECT status FROM reports WHERE id = ?2 AND ${IN_SCOPE}`).bind(scope(c), id).first<{ status: Status }>();
  if (!row) return fail(404, 'البلاغ غير موجود');
  if (!canMove(row.status, to)) fail(409, 'حالة البلاغ لا تسمح بهذه الخطوة');
  const done = await c.env.DB.prepare('UPDATE reports SET status = ?, updated_at = ? WHERE id = ? AND status = ?').bind(to, Date.now(), id, row.status).run();
  if (!done.meta.changes) fail(409, 'عدّل موظف آخر هذا البلاغ');
  await audit(c, STATUS[to], String(id));
  return c.json({ ok: true });
});

export default app;
