/**
 * Sätteri (Astro's Markdown processor) HAST plugin: in the glossary article
 * only, give each entry paragraph (one that opens with a bold term) an id, so a
 * page can link to one definition. Other markdown is left alone.
 */
import { glossaryId } from './glossary-id.mjs';

export const glossaryIdsPlugin = {
  name: 'glossary-ids',
  element: {
    filter: ['p'],
    visit(node, ctx) {
      if (!String(ctx.fileURL ?? '').includes('vt-4-glossary')) return;
      if (typeof node.properties?.id === 'string') return;
      const first = (node.children ?? []).find((c) => !(c.type === 'text' && c.value.trim() === ''));
      if (!first || first.type !== 'element' || first.tagName !== 'strong') return;
      const id = glossaryId(ctx.textContent(first));
      if (id) ctx.setProperty(node, 'id', id);
    },
  },
};
