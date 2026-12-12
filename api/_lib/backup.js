'use strict';
/* نسخة يومية من المحتوى في الريبو نفسه (فرع منفصل، مش main).
   الاسترجاع بيعمل نسخة جديدة فوق الحالية، فتقدر ترجع عنها كمان. */
const { gh, cfg, readFile, commitFile, commitFiles, editHead, dataJsContent, openPR } = require('./github');
const { DATA_PATH } = require('./dataset');
const fmt = require('./fmt');

const DIR = process.env.BACKUP_DIR || '_backups';
const BRANCH = process.env.GITHUB_BACKUP_BRANCH || 'admin/backups';
const KEEP = Number(process.env.BACKUP_KEEP_DAYS || 30);

async function ensureBranch() {
  const c = cfg();
  if (BRANCH === c.base || BRANCH === 'main' || BRANCH === c.work) throw new Error('unsafe backup branch configuration');
  try { await gh('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(BRANCH)); return; }
  catch (e) { if (e.status !== 404) throw e; }
  const baseRef = await gh('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(c.base));
  await gh('/repos/' + c.repo + '/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + BRANCH, sha: baseRef.object.sha }) });
}

async function listSnapshots() {
  const c = cfg();
  try {
    const items = await gh('/repos/' + c.repo + '/contents/' + DIR + '?ref=' + encodeURIComponent(BRANCH));
    return (items || []).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f.name)).map((f) => ({
      id: f.name.replace('.json', ''),
      at: fmt.when(new Date(f.name.replace('.json', '') + 'T02:00:00Z').getTime()),
      size: fmt.bytes(f.size),
      files: 1,
      raw: new Date(f.name.replace('.json', '')).getTime()
    })).sort((a, b) => b.raw - a.raw);
  } catch (e) { if (e.status === 404) return []; throw e; }
}

async function run() {
  await ensureBranch();
  const src = await readFile(DATA_PATH, cfg().base);
  const data = JSON.parse(src.content || '{}');
  const id = fmt.day();
  const snapshot = JSON.stringify({ id: id, at: new Date().toISOString(), data: data }, null, 2);
  const res = await commitFile({ path: DIR + '/' + id + '.json', content: snapshot, branch: BRANCH, message: 'backup: ' + id });

  const snaps = await listSnapshots();
  const old = snaps.slice(KEEP);
  for (const s of old) {
    try {
      const f = await gh('/repos/' + cfg().repo + '/contents/' + DIR + '/' + s.id + '.json?ref=' + encodeURIComponent(BRANCH));
      await gh('/repos/' + cfg().repo + '/contents/' + DIR + '/' + s.id + '.json', {
        method: 'DELETE', body: JSON.stringify({ message: 'backup: prune ' + s.id, sha: f.sha, branch: BRANCH })
      });
    } catch (e) { /* لو النسخة القديمة اتشالت خلاص */ }
  }
  return { id: id, commit: res.commit, pruned: old.length };
}

async function restore(id) {
  const f = await readFile(DIR + '/' + id + '.json', BRANCH);
  const snap = JSON.parse(f.content || '{}');
  if (!snap.data) throw new Error('النسخة دي مش سليمة');
  const head = await editHead();
  const res = await commitFiles({ expectedHead: head, files: [{ path: DATA_PATH, content: JSON.stringify(snap.data, null, 2) }, { path: 'data.js', content: dataJsContent(snap.data) }], message: 'restore: ' + id });
  const pr = await openPR({ title: 'استرجاع نسخة ' + id, body: 'رجّع المحتوى لنسخة ' + id + ' من الباك أب.' });
  return { commit: res.commit, pr: pr.url };
}

module.exports = { run, restore, listSnapshots, BRANCH };
