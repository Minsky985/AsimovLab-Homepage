let site, posts, seq = 0;
const load = async (path, type = 'json') => {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(path);
  return res[type]();
};

async function render() {
  const mine = ++seq;
  const [, kind, id] = location.hash.split('/');
  const q = $('#search').value.trim().toLowerCase();
  const link = (name, href, count, active) => {
    const a = el('a', { href }, el('span', { textContent: name }), el('span', { textContent: count }));
    if (active) a.setAttribute('aria-current', 'page');
    return a;
  };
  $('#dirs').replaceChildren(
    link('전체', '#/', posts.length, !kind),
    ...site.directories.map(d => link(d.name, `#/d/${d.id}`, posts.filter(p => p.dir === d.id).length, kind === 'd' && id === d.id)));

  const main = $('#main');
  const post = kind === 'p' && posts.find(p => p.id === id);
  if (post && !q) {
    const body = el('div', { className: 'prose' });
    body.innerHTML = renderMarkdown(await load(`posts/${post.id}.md`, 'text'));
    if (mine !== seq) return;
    const dir = site.directories.find(d => d.id === post.dir);
    main.replaceChildren(el('article', {},
      el('p', { className: 'label', textContent: `${dir?.name ?? ''} · ${post.date}` }),
      el('h1', { textContent: post.title }), body));
    document.title = `${post.title} — ${site.title}`;
    return;
  }
  const dir = kind === 'd' && site.directories.find(d => d.id === id);
  const list = posts.filter(p => (!dir || p.dir === dir.id) && `${p.title} ${p.summary}`.toLowerCase().includes(q)).sort(byDate);
  main.replaceChildren(
    el('h1', { className: 'hero', textContent: dir ? dir.name : site.tagline }),
    el('p', { className: 'intro', textContent: dir ? dir.description : site.about }),
    ...list.map(p => el('a', { className: 'row', href: `#/p/${p.id}` },
      el('span', { className: 'date', textContent: p.date.replaceAll('-', '.') }),
      el('div', {}, el('h2', { textContent: p.title }), el('p', { textContent: p.summary })))));
  if (!list.length) main.append(el('p', { className: 'intro', textContent: '아직 글이 없습니다.' }));
  document.title = site.title;
}

const fail = () => { $('#main').textContent = '글을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.'; };
(async () => {
  [site, posts] = await Promise.all([load('data/site.json'), load('data/posts.json')]);
  $('#brand').textContent = site.title;
  $('#foot').textContent = `© ${new Date().getFullYear()} ${site.title}`;
  addEventListener('hashchange', () => { $('#search').value = ''; render().catch(fail); scrollTo(0, 0); });
  $('#search').addEventListener('input', () => render().catch(fail));
  await render();
})().catch(fail);
