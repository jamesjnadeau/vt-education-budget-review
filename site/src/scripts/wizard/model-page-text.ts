/**
 * The what-if page's source as text, with the foundation compare card written in place, for the
 * tests that read the page as text. ModelWizardPage.astro renders `<FoundationCard>` with no
 * props, so the card's markup goes there with each prop at its default and each slot at its
 * fallback, as the build does. A child the page passes with `slot="<name>"` takes that slot's place
 * instead (without the `slot` attribute, as Astro writes it). Test support only: it reads files, so
 * no page script imports it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const COMPONENTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'components');

/** A use of the card: `<FoundationCard />`, or `<FoundationCard>…</FoundationCard>` with slotted children. */
const CARD_USE = /<FoundationCard \/>|<FoundationCard>([\s\S]*?)<\/FoundationCard>/g;

/** The children a use passes by slot name: `<tag slot="name" …>…</tag>` → `<tag …>…</tag>`. */
function slotted(children: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [, tag, before, name, after, inner] of children.matchAll(/<(\w+)([^>]*?) slot="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g)) {
    out.set(name as string, `<${tag}${before}${after}>${inner}</${tag}>`);
  }
  return out;
}

/** `page` with its one card use replaced by `card`'s template, props at their defaults. */
export function inlineFoundationCard(page: string, card: string): string {
  const parts = card.split(/^---$/m);
  if (parts.length !== 3) throw new Error('FoundationCard.astro: expected one frontmatter block');
  const [, frontmatter, body] = parts as [string, string, string];
  let template = body.trim();
  for (const [, name, value] of frontmatter.matchAll(/^\s+(\w+) = '([^']*)',$/gm)) {
    template = template.replaceAll(`={${name}}`, `="${value}"`).replaceAll(`{${name}}`, value as string);
  }
  const uses = [...page.matchAll(CARD_USE)];
  if (uses.length !== 1) throw new Error('ModelWizardPage.astro: expected one <FoundationCard />');
  const use = uses[0] as RegExpExecArray;
  const children = slotted(use[1] ?? '');
  template = template.replace(/<slot name="([^"]+)">([\s\S]*?)<\/slot>/g, (_, name: string, fallback: string) => children.get(name) ?? fallback);
  if (/\{\w+\}|<slot\b/.test(template)) throw new Error('FoundationCard.astro: a prop or slot has no default');
  return page.slice(0, use.index) + template + page.slice(use.index + use[0].length);
}

/** ModelWizardPage.astro with the card in place. */
export function modelPageText(): string {
  return inlineFoundationCard(
    readFileSync(join(COMPONENTS, 'ModelWizardPage.astro'), 'utf8'),
    readFileSync(join(COMPONENTS, 'FoundationCard.astro'), 'utf8'),
  );
}
