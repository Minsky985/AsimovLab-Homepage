const AUTH_KEY = 'blog-auth:' + location.pathname;
const DRAFT_KEY = 'blog-draft:' + location.pathname;
const ITERATIONS = 600000;
let cfg, site, posts, editing = null, dirty = false;
const localImages = {};

/* ---------- 암호화 ---------- */
const enc = new TextEncoder();
const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function deriveKey(id, pw, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(JSON.stringify([id, pw])), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(data, id, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(id, pw, salt), enc.encode(JSON.stringify(data)));
  return { salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}
async function open_(box, id, pw) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await deriveKey(id, pw, unb64(box.salt)), unb64(box.ct));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function storedBox() {
  const local = localStorage.getItem(AUTH_KEY);
  if (local) return JSON.parse(local);
  const res = await fetch('data/auth.json', { cache: 'no-store' });
  return res.ok ? res.json() : null;
}

/* ---------- GitHub API ---------- */
async function gh(path, options = {}) {
  const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {
    ...options, cache: 'no-store',
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json' }
  });
  if (!res.ok) throw new Error(`GitHub 오류 ${res.status}: ${(await res.json().catch(() => ({}))).message ?? ''}`);
  return res.json();
}
const post_ = (path, body, method = 'POST') => gh(path, { method, body: JSON.stringify(body) });
async function readFile(path, ref) {
  const file = await gh(`/contents/${path}?ref=${ref}`);
  return new TextDecoder().decode(unb64(file.content.replace(/\n/g, '')));
}
const headSha = async () => (await gh(`/git/ref/heads/${cfg.branch}`)).object.sha;
const readData = async ref => Promise.all(['data/site.json', 'data/posts.json'].map(async p => JSON.parse(await readFile(p, ref))));

/* 여러 파일을 한 번의 커밋으로 반영. change()는 최신 데이터를 받아 파일 목록을 돌려준다. */
async function commit(message, change) {
  const head = await headSha();
  const [s, p] = await readData(head);
  const files = await change(s, p);
  const base = await gh(`/git/commits/${head}`);
  const tree = await post_('/git/trees', {
    base_tree: base.tree.sha,
    tree: files.map(f => ({ path: f.path, mode: '100644', type: 'blob', ...('content' in f ? { content: f.content } : { sha: f.sha }) }))
  });
  const next = await post_('/git/commits', { message, tree: tree.sha, parents: [head] });
  await post_(`/git/refs/heads/${cfg.branch}`, { sha: next.sha }, 'PATCH');
  site = s; posts = p;
}
const json = (path, data) => ({ path, content: JSON.stringify(data, null, 2) + '\n' });

/* ---------- 화면 ---------- */
let timer;
function say(text, keep) {
  clearTimeout(timer);
  $('#status').textContent = text;
  $('#status').hidden = false;
  if (!keep) timer = setTimeout(() => { $('#status').hidden = true; }, 6000);
}
let busy = false;
async function run(task) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  try { say('처리 중…', true); $('#status').hidden = false; await task(); }
  catch (e) { say(e.message || '실패했습니다.'); }
  finally { busy = false; document.querySelectorAll('button').forEach(b => b.disabled = false); }
}
const show = id => ['setup', 'login', 'app'].forEach(x => $('#' + x).hidden = x !== id);
function tab(name) {
  ['write', 'list', 'settings'].forEach(x => $('#' + x).hidden = x !== name);
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === name));
  if (name === 'list') drawList();
  if (name === 'settings') drawSettings();
}
function preview() {
  let html = renderMarkdown($('#body').value);
  for (const [path, url] of Object.entries(localImages)) html = html.replaceAll(`src="${path}"`, `src="${url}"`);
  $('#preview').innerHTML = html;
}
function fillDirs() {
  const keep = $('#dir').value;
  $('#dir').replaceChildren(...site.directories.map(d => el('option', { value: d.id, textContent: d.name })));
  if (site.directories.some(d => d.id === keep)) $('#dir').value = keep;
}
const today = () => new Date().toLocaleDateString('sv-SE');
function setForm(p = {}, body = '') {
  editing = p.id ?? null;
  $('#title').value = p.title ?? '';
  if (p.dir) $('#dir').value = p.dir;
  $('#date').value = p.date ?? today();
  $('#summary').value = p.summary ?? '';
  $('#body').value = body;
  $('#publish').textContent = editing ? '수정 발행' : '발행';
  dirty = false;
  preview();
}
const formData = () => ({ id: editing, title: $('#title').value.trim(), dir: $('#dir').value, date: $('#date').value || today(), summary: $('#summary').value.trim() });
const discardOk = () => !dirty || confirm('저장하지 않은 내용을 버릴까요?');

function drawList() {
  $('#list').replaceChildren(...[...posts].sort(byDate).map(p => {
    const edit = el('button', { textContent: '수정', onclick: () => discardOk() && run(async () => {
      setForm(p, await readFile(`posts/${p.id}.md`, await headSha()));
      tab('write'); say('불러왔습니다.');
    }) });
    const del = el('button', { textContent: '삭제', onclick: () => confirm(`"${p.title}" 글을 삭제할까요?`) && run(async () => {
      await commit(`Delete post: ${p.title}`, (s, list) => {
        const i = list.findIndex(x => x.id === p.id);
        if (i < 0) throw new Error('이미 삭제된 글입니다.');
        list.splice(i, 1);
        return [json('data/posts.json', list), { path: `posts/${p.id}.md`, sha: null }];
      });
      if (editing === p.id) setForm();
      drawList(); say('삭제했습니다.');
    }) });
    return el('div', { className: 'item' },
      el('div', {}, el('strong', { textContent: p.title }), el('div', { className: 'date', textContent: p.date })),
      el('div', { className: 'bar' }, edit, del));
  }));
}

function dirRow(d) {
  const row = el('div', { className: 'dirrow' },
    el('input', { value: d.name, placeholder: '이름', ariaLabel: '디렉토리 이름' }),
    el('input', { value: d.description, placeholder: '설명', ariaLabel: '디렉토리 설명' }),
    el('button', { textContent: '삭제', onclick: () => {
      if (posts.some(p => p.dir === d.id)) return say('글이 있는 디렉토리는 삭제할 수 없습니다. 글을 먼저 옮겨 주세요.');
      row.remove();
    } }));
  row.dataset.id = d.id;
  return row;
}
function drawSettings() {
  for (const k of ['title', 'tagline', 'about']) $('#s-' + k).value = site[k];
  $('#s-dirs').replaceChildren(...site.directories.map(dirRow));
}

async function enter() {
  [site, posts] = await readData(await headSha());
  fillDirs();
  const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
  if (draft) setForm(draft, draft.body); else setForm();
  show('app'); tab('write'); $('#logout').hidden = false;
  say(draft ? '임시저장한 글을 불러왔습니다.' : '로그인했습니다.');
}

/* ---------- 이벤트 ---------- */
$('#setup').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); run(async () => {
  if (f.pw !== f.pw2) throw new Error('비밀번호가 서로 다릅니다.');
  cfg = { owner: f.owner.trim(), repo: f.repo.trim(), branch: f.branch.trim(), token: f.token.trim() };
  await readData(await headSha());
  const box = await seal(cfg, f.id, f.pw);
  if (f.share) await commit('Add admin login', () => [json('data/auth.json', box)]);
  localStorage.setItem(AUTH_KEY, JSON.stringify(box));
  e.target.reset();
  await enter();
}); };
$('#login').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); run(async () => {
  const box = await storedBox();
  try { cfg = await open_(box, f.id, f.pw); }
  catch { await new Promise(r => setTimeout(r, 1000)); throw new Error('ID 또는 비밀번호가 올바르지 않습니다.'); }
  e.target.reset();
  await enter();
}); };
$('#reconfig').onclick = () => { if (confirm('이 브라우저의 로그인 설정을 지우고 새로 설정할까요?')) { localStorage.removeItem(AUTH_KEY); show('setup'); } };
$('#logout').onclick = () => { if (discardOk()) { dirty = false; location.reload(); } };
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));
document.querySelectorAll('[data-md]').forEach(b => b.onclick = () => {
  const t = $('#body'), [pre, post] = b.dataset.md.split('|');
  t.setRangeText(pre + t.value.slice(t.selectionStart, t.selectionEnd) + post, t.selectionStart, t.selectionEnd, 'end');
  t.focus(); dirty = true; preview();
});
$('#write').addEventListener('input', e => { if (e.target.id !== 'image') { dirty = true; preview(); } });
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

$('#image').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) run(async () => {
  if (file.size > 5 * 1024 * 1024) throw new Error('이미지는 5MB 이하만 올릴 수 있습니다.');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[file.type];
  if (!ext) throw new Error('PNG, JPG, GIF, WEBP만 가능합니다.');
  const path = `images/${Date.now()}.${ext}`;
  const blob = await post_('/git/blobs', { content: b64(await file.arrayBuffer()), encoding: 'base64' });
  await commit(`Add image: ${path}`, () => [{ path, sha: blob.sha }]);
  localImages[path] = URL.createObjectURL(file);
  $('#body').setRangeText(`\n![이미지 설명](${path})\n`, $('#body').selectionStart, $('#body').selectionEnd, 'end');
  dirty = true; preview(); say('이미지를 올렸습니다.');
}); };

$('#draft').onclick = () => {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...formData(), body: $('#body').value }));
  dirty = false; say('이 브라우저에 임시저장했습니다.');
};
$('#new').onclick = () => { if (discardOk()) { localStorage.removeItem(DRAFT_KEY); setForm(); } };
$('#publish').onclick = () => run(async () => {
  const data = formData(), body = $('#body').value;
  if (!data.title || !body.trim() || !data.dir) throw new Error('제목, 디렉토리, 본문을 입력해 주세요.');
  const isNew = !data.id;
  data.id ||= `${data.date}-${Date.now().toString(36)}`;
  data.summary ||= body.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/[#>*`_\[\]-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);
  await commit(`${isNew ? 'Publish' : 'Update'}: ${data.title}`, (s, list) => {
    if (!s.directories.some(d => d.id === data.dir)) throw new Error('디렉토리가 없습니다. 다시 로그인해 주세요.');
    const i = list.findIndex(x => x.id === data.id);
    if (i < 0) list.push(data); else list[i] = data;
    return [json('data/posts.json', list), { path: `posts/${data.id}.md`, content: body }];
  });
  localStorage.removeItem(DRAFT_KEY);
  setForm(data, body);
  say('발행했습니다. 블로그 반영까지 1~2분 걸립니다.');
});

$('#add-dir').onclick = () => $('#s-dirs').append(dirRow({ id: 'd' + Date.now().toString(36), name: '', description: '' }));
$('#save-site').onclick = () => run(async () => {
  const directories = [...$('#s-dirs').children].map(r => { const [n, d] = r.querySelectorAll('input'); return { id: r.dataset.id, name: n.value.trim(), description: d.value.trim() }; });
  if (!directories.length || directories.some(d => !d.name)) throw new Error('디렉토리 이름을 모두 입력해 주세요.');
  const next = { title: $('#s-title').value.trim(), tagline: $('#s-tagline').value.trim(), about: $('#s-about').value.trim(), directories };
  await commit('Update site settings', (s, list) => {
    if (list.some(p => !directories.some(d => d.id === p.dir))) throw new Error('글이 있는 디렉토리는 삭제할 수 없습니다.');
    Object.assign(s, next);
    return [json('data/site.json', s)];
  });
  fillDirs(); say('저장했습니다. 반영까지 1~2분 걸립니다.');
});

(async () => {
  if (location.hostname.endsWith('.github.io')) {
    const owner = location.hostname.split('.')[0], first = location.pathname.split('/')[1];
    $('#setup').elements.owner.value = owner;
    $('#setup').elements.repo.value = first && !first.endsWith('.html') ? first : location.hostname;
  }
  show(await storedBox() ? 'login' : 'setup');
})().catch(e => say(e.message));
