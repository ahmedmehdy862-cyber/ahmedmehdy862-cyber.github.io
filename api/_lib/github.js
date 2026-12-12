'use strict';
/* GitHub من السيرفر بس. التوكن في متغيرات Vercel، مش في المتصفح أبدًا.
   كل كتابة بتروح على فرع شغل + طلب مراجعة، ومش على الفرع الأساسي. */
const API = 'https://api.github.com';

function cfg() {
  const token = process.env.GITHUB_TOKEN || '';
  const repo = process.env.GITHUB_REPO || '';
  const base = process.env.GITHUB_BASE_BRANCH || 'main';
  const work = process.env.GITHUB_WORK_BRANCH || 'admin/edits';
  if (!token || !repo) { const e = new Error('GITHUB_TOKEN / GITHUB_REPO مش متظبطين'); e.code = 'GH_NOT_CONFIGURED'; throw e; }
  if (base === work || work === 'main') { const e = new Error('unsafe GitHub branch configuration'); e.code = 'GH_NOT_CONFIGURED'; throw e; }
  return { token, repo, base, work };
}

async function gh(path, opts) {
  const c = cfg();
  const r = await fetch(API + path, Object.assign({
    headers: {
      authorization: 'Bearer ' + c.token,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'portfolio-admin'
    }
  }, opts || {}));
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = { raw: text }; }
  if (!r.ok) {
    const err = new Error('github ' + r.status + ': ' + ((body && body.message) || ''));
    err.status = r.status; err.body = body; throw err;
  }
  return body;
}

async function readFile(path, ref) {
  const c = cfg();
  const q = '?ref=' + encodeURIComponent(ref || c.base);
  const d = await gh('/repos/' + c.repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/') + q);
  const content = Buffer.from(d.content || '', 'base64').toString('utf8');
  return { content: content, sha: d.sha, path: path };
}

async function readJson(path, ref) {
  const f = await readFile(path, ref);
  return { data: JSON.parse(f.content || '{}'), sha: f.sha };
}

function safeBranch(branch, c) {
  if (branch === c.base || branch === 'main') throw new Error('refusing to write the base branch');
}

async function editHead() {
  const c = cfg();
  try {
    const head = await gh('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(c.work));
    return head.object.sha;
  } catch (e) {
    if (e.status !== 404) throw e;
    const head = await gh('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(c.base));
    return head.object.sha;
  }
}

function editConflict() {
  const err = new Error('فيه تعديل أحدث. حدّث الصفحة قبل الحفظ وحاول تاني.');
  err.status = 409;
  return err;
}

async function ensureBranch(branch) {
  const c = cfg();
  safeBranch(branch, c);
  try { await gh('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(branch)); return; }
  catch (e) { if (e.status !== 404) throw e; }
  const baseRef = await gh('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(c.base));
  await gh('/repos/' + c.repo + '/git/refs', {
    method: 'POST',
    body: JSON.stringify({ ref: 'refs/heads/' + branch, sha: baseRef.object.sha })
  });
}

async function commitFile(opts) {
  const c = cfg();
  const branch = opts.branch || c.work;
  await ensureBranch(branch);
  let sha;
  try { sha = (await readFile(opts.path, branch)).sha; } catch (e) { if (e.status !== 404) throw e; }
  const payload = {
    message: opts.message || 'admin: update ' + opts.path,
    content: Buffer.from(opts.content, 'utf8').toString('base64'),
    branch: branch
  };
  if (sha) payload.sha = sha;
  const res = await gh('/repos/' + c.repo + '/contents/' + opts.path.split('/').map(encodeURIComponent).join('/'), {
    method: 'PUT', body: JSON.stringify(payload)
  });
  return { commit: res.commit && res.commit.html_url, sha: res.commit && res.commit.sha, branch: branch };
}

async function openPR(opts) {
  const c = cfg();
  try {
    const pr = await gh('/repos/' + c.repo + '/pulls', {
      method: 'POST',
      body: JSON.stringify({
        head: opts.head || c.work, base: c.base,
        title: opts.title || 'تعديلات من لوحة التحكم',
        body: opts.body || 'تعديلات من لوحة التحكم. راجعها قبل الدمج.'
      })
    });
    return { url: pr.html_url, number: pr.number };
  } catch (e) {
    if (e.status === 422) {
      const q = new URLSearchParams({ state: 'open', head: c.repo.split('/')[0] + ':' + (opts.head || c.work), base: c.base });
      const prs = await gh('/repos/' + c.repo + '/pulls?' + q);
      if (prs.length) return { url: prs[0].html_url, number: prs[0].number };
    }
    throw e;
  }
}


/* كتابة أكتر من ملف في كوميت واحد (data.json + data.js مع بعض) */
async function commitFiles(opts) {
  const c = cfg();
  const branch = opts.branch || c.work;
  await ensureBranch(branch);
  const head = await gh('/repos/' + c.repo + '/git/ref/heads/' + encodeURIComponent(branch));
  const headSha = head.object.sha;
  if (opts.expectedHead && headSha !== opts.expectedHead) throw editConflict();
  const headCommit = await gh('/repos/' + c.repo + '/git/commits/' + headSha);
  const baseTree = headCommit.tree.sha;
  const tree = [];
  for (const f of opts.files) {
    const blob = await gh('/repos/' + c.repo + '/git/blobs', {
      method: 'POST', body: JSON.stringify({ content: f.content, encoding: f.encoding === 'base64' ? 'base64' : 'utf-8' })
    });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await gh('/repos/' + c.repo + '/git/trees', {
    method: 'POST', body: JSON.stringify({ base_tree: baseTree, tree: tree })
  });
  const commit = await gh('/repos/' + c.repo + '/git/commits', {
    method: 'POST', body: JSON.stringify({ message: opts.message || 'admin: update', tree: newTree.sha, parents: [headSha] })
  });
  try {
    await gh('/repos/' + c.repo + '/git/refs/heads/' + encodeURIComponent(branch), {
      method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false })
    });
  } catch (e) {
    if (e.status === 409 || e.status === 422) throw editConflict();
    throw e;
  }
  return { commit: commit.html_url, sha: commit.sha, branch: branch };
}

/* نفس محتوى data.json بصيغة data.js اللي الموقع بيقراه فعليًا */
function dataJsContent(payload) {
  return '/* ============================================\n' +
    '   Portfolio data - edit this file only\n' +
    '   Name | Projects | Services | Numbers\n' +
    '   Values may be a plain string, or { "en": "...", "ar": "..." }\n' +
    '   (يُحدَّث تلقائيًا مع كل نشر — نفس محتوى data.json)\n' +
    '   ============================================ */\n' +
    'const SITE_DATA = ' + JSON.stringify(payload, null, 2) + ';\n\n' +
    "if (typeof module !== 'undefined' && module.exports) module.exports = SITE_DATA;\n";
}

module.exports = { cfg, gh, editHead, editConflict, readFile, readJson, ensureBranch, commitFile, commitFiles, dataJsContent, openPR };
