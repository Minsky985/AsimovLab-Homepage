const $ = s => document.querySelector(s);
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}
function renderMarkdown(md) {
  return DOMPurify.sanitize(marked.parse(md), { FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style'] });
}
const byDate = (a, b) => b.date.localeCompare(a.date);
