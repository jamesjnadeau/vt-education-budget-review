/**
 * The FAQ page (/faq/). One list feeds both the page and its FAQPage structured
 * data, so the two cannot drift apart. Facts in each answer come from the source
 * log in docs/superpowers/specs/2026-11-29-faq-sources.md; faq.test.ts checks
 * the shape (one-sentence short answer, 80-150 word body, allowed tags, sources).
 *
 * Links inside `body` and `readMore.href` are root-relative with no base prefix;
 * the page adds the prefix with `rebaseLinks`.
 */
import { glossaryHref } from './glossary.ts';

export interface FaqSource {
  label: string;
  url: string;
}

export interface FaqEntry {
  /** Stable anchor: /faq/#<id>. Keep it when the question is reworded. */
  id: string;
  question: string;
  /** One plain-text sentence that answers the question. */
  short: string;
  /** HTML limited to ALLOWED_TAGS. */
  body: string;
  readMore: { href: string; label: string };
  sources: FaqSource[];
  /** ISO date the facts were last checked against the sources. */
  asOf: string;
}

/** Tags allowed in an answer body (the set search engines accept in FAQ answers). */
export const ALLOWED_TAGS: readonly string[] = ['p', 'a', 'strong', 'em', 'ul', 'li'];

export function faqHref(id: string): string {
  return `/faq/#${id}`;
}

export function wordCount(html: string): number {
  return html
    .replace(/<[^>]*>/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

export function tagsIn(html: string): string[] {
  return [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)].map((m) => m[1]!.toLowerCase());
}

/** Prefix root-relative links (href="/...") with `prefix`; leaves https:, #, mailto: links alone. */
export function rebaseLinks(html: string, prefix: string): string {
  if (!prefix) return html;
  return html.replace(/href="\/(?!\/)/g, `href="${prefix}/`);
}

/** schema.org FAQPage for the given entries; `origin` is the site's absolute root (with any base). */
export function faqJsonLd(entries: FaqEntry[], origin: string): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map((e) => ({
      '@type': 'Question',
      name: e.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: rebaseLinks(`<p><strong>${e.short}</strong></p>${e.body}`, origin),
      },
    })),
  };
}

const CHECKED = '2026-11-29';

const TAX_RATE_FAQ: FaqSource = {
  label: 'Vermont Department of Taxes, Education Tax Rate FAQ',
  url: 'https://tax.vermont.gov/property/education-property-tax-rates/faqs',
};
const PTC_PAGE: FaqSource = {
  label: 'Vermont Department of Taxes, Property Tax Credit',
  url: 'https://tax.vermont.gov/ptc',
};
const AOE_EXPLAINED: FaqSource = {
  label: "Agency of Education, Vermont's Education Funding System Explained (2024)",
  url: 'https://education.vermont.gov/sites/aoe/files/documents/edu-vermont-education-funding-system-explained-2024.pdf',
};
const TAX_BILL: FaqSource = {
  label: 'Vermont Department of Taxes, Your Vermont Property Tax Bill',
  url: 'https://tax.vermont.gov/property/tax-bill',
};

const RATE_PIECE = '/explanations/vt-2-how-your-rate-is-set/';

export const FAQ: FaqEntry[] = [
  {
    id: 'cla',
    question: 'What is the common level of appraisal (CLA) for?',
    short: "It makes every town pay its fair share into the State's Education Fund, even when the town's listed property values are out of date.",
    body: `<p>Since 1997 all school property tax goes into one statewide <a href="${glossaryHref('educationFund')}">Education Fund</a>. But each town sets its own listed values, and towns don't reappraise every year. A town whose values lag behind the market would send less than its share, and a town listed above the market would send more.</p>
<p>So every year the Tax Department compares listed values with actual sale prices over the past three years. That ratio is the town's <a href="${glossaryHref('cla')}">CLA</a>. Below 100% means homes are listed for less than they sell for. The State divides the town's tax rate by its CLA (compared with the state average), so a town listed low gets a higher rate. That is why two towns in one district can have different rates. The CLA never changes what your home is listed at, only the rate applied to it.</p>`,
    readMore: { href: `${RATE_PIECE}#part-5-the-cla-the-thing-that-makes-people-furious`, label: 'The CLA, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ],
    asOf: CHECKED,
  },
  {
    id: 'property-tax-credit',
    question: 'What is the property tax credit for?',
    short: "It lowers the school tax on your home when that tax is high compared with your household income.",
    body: `<p>A home's value is not always a good measure of what its owners can afford to pay. The credit lets most resident homeowners pay school tax partly based on income instead. About two-thirds of Vermont homeowners get one each year.</p>
<p>To qualify, you must file a <a href="${glossaryHref('homestead')}">Homestead Declaration</a>, have lived in Vermont all year, and have household income under the limit ($115,400 for 2025 income). You claim it on Form HS-122 and Schedule HI-144, usually with your income tax return by April 15. The State pays the credit to your town, and it shows on your bill as the "Education State Payment".</p>
<p>The homestead rates on this site's town pages are the rates before this credit, so many households pay less than the rate alone suggests.</p>`,
    readMore: { href: `${RATE_PIECE}#part-6-income-sensitivity-or-why-your-neighbors-bill-is-different`, label: 'Income sensitivity, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, PTC_PAGE, AOE_EXPLAINED, TAX_BILL],
    asOf: CHECKED,
  },
  {
    id: 'credit-lag',
    question: 'Why did my property tax credit go down when my income dropped?',
    short: "Because the credit on this year's bill is based on last year's income, so a drop in income shows up a year later.",
    body: `<p>The Tax Department calls this the "lag" or "lookback". When you file in the spring, you report your household income from the year before. The credit worked out from that claim is applied to the <em>next</em> property tax bill. So any change in your income, your home's value or your town's rate takes about a year to reach your credit.</p>
<p>The credit can also shrink even when nothing about you changed. The income limit is recalculated every year, and when home values rise faster than incomes, the limit falls: it was $128,000 for 2023 income and $115,400 for 2025 income. Credits also fade out gradually as income nears the limit. Lower income should show up in the following year's credit.</p>`,
    readMore: { href: `${RATE_PIECE}#part-6-income-sensitivity-or-why-your-neighbors-bill-is-different`, label: 'Income sensitivity, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, PTC_PAGE],
    asOf: CHECKED,
  },
];
