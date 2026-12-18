/**
 * The what-if page's source as text, with the foundation compare card written in place, for the
 * tests that read the page as text. ModelWizardPage.astro renders `<FoundationCard />` with no
 * props, so the card's markup goes there with each prop at its default and each slot at its
 * fallback, as the build does. Test support only: it reads files, so no page script imports it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const COMPONENTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'components');

/** `page` with its one `<FoundationCard />` replaced by `card`'s template, props at their defaults. */
export function inlineFoundationCard(page: string, card: string): string {
  const parts = card.split(/^---$/m);
  if (parts.length !== 3) throw new Error('FoundationCard.astro: expected one frontmatter block');
  const [, frontmatter, body] = parts as [string, string, string];
  let template = body.trim();
  for (const [, name, value] of frontmatter.matchAll(/^\s+(\w+) = '([^']*)',$/gm)) {
    template = template.replaceAll(`={${name}}`, `="${value}"`).replaceAll(`{${name}}`, value as string);
  }
  template = template.replace(/<slot name="[^"]+">([\s\S]*?)<\/slot>/g, '$1');
  if (/\{\w+\}|<slot\b/.test(template)) throw new Error('FoundationCard.astro: a prop or slot has no default');
  const uses = page.split('<FoundationCard />');
  if (uses.length !== 2) throw new Error('ModelWizardPage.astro: expected one <FoundationCard />');
  return uses.join(template);
}

/** ModelWizardPage.astro with the card in place. */
export function modelPageText(): string {
  return inlineFoundationCard(
    readFileSync(join(COMPONENTS, 'ModelWizardPage.astro'), 'utf8'),
    readFileSync(join(COMPONENTS, 'FoundationCard.astro'), 'utf8'),
  );
}
