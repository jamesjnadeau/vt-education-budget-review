/** Every place a letter or digit touches an inline tag with no space between them, outside tag text. */
export function gluedWords(html: string): string[] {
  const out: string[] = [];
  const open = /([A-Za-z0-9])<(a|strong|em)\b/g;
  const close = /<\/(a|strong|em)>([A-Za-z0-9])/g;
  for (const re of [open, close]) {
    for (const m of html.matchAll(re)) out.push(html.slice(Math.max(0, m.index! - 20), m.index! + 60));
  }
  return out;
}
