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

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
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
        text: rebaseLinks(`<p><strong>${escapeHtml(e.short)}</strong></p>${e.body}`, origin),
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

const AOE_BUDGET: FaqSource = {
  label: "Agency of Education, What Happens When a School Budget Doesn't Pass? (revised September 18, 2026)",
  url: 'https://education.vermont.gov/sites/aoe/files/documents/edu-memo-what-happens-when-a-budget-fails-2026.pdf',
};
const HS_FAQ: FaqSource = {
  label: 'Vermont Department of Taxes, Homestead Declaration FAQ',
  url: 'https://tax.vermont.gov/property-owners/homestead-declaration/faqs',
};
const MUNI_FAQ: FaqSource = {
  label: 'Vermont Department of Taxes, Municipalities FAQ',
  url: 'https://tax.vermont.gov/municipal-officials/municipalities/faqs',
};
const RENTER: FaqSource = {
  label: 'Vermont Department of Taxes, Renter Credit',
  url: 'https://tax.vermont.gov/renter-credit',
};
const STATEWIDE_ADJ: FaqSource = {
  label: 'Vermont Department of Taxes, Statewide Adjustment',
  url: 'https://tax.vermont.gov/statewide-adjustment',
};
const AOE_TRANSFORMATION: FaqSource = {
  label: 'Agency of Education, Education Transformation',
  url: 'https://education.vermont.gov/schools/school-governance/education-transformation',
};

const RATE_PIECE = '/explanations/vt-2-how-your-rate-is-set/';

export const FAQ: FaqEntry[] = [
  {
    id: 'cla',
    question: 'What is the common level of appraisal (CLA) for?',
    short: "It makes every town pay its fair share into the State's Education Fund, even when the town's listed property values are out of date.",
    body: `<p>Since Act 60 of 1997, school property tax goes into one statewide <a href="${glossaryHref('educationFund')}">Education Fund</a>. But each town sets its own listed values, and towns don't reappraise every year. A town whose values lag behind the market would send less than its share, and a town listed above the market would send more.</p>
<p>So every year the Tax Department compares listed values with actual sale prices over the past three years. That ratio is the town's <a href="${glossaryHref('cla')}">CLA</a>. Below 100% means homes are listed for less than they sell for. The State divides the district's tax rate by the town's CLA (compared with the state average), so a town listed low gets a higher rate. That is why two towns in one district can have different rates. The CLA never changes what your home is listed at, only the rate applied to it.</p>`,
    readMore: { href: `${RATE_PIECE}#part-5-the-cla-the-thing-that-makes-people-furious`, label: 'The CLA, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ],
    asOf: CHECKED,
  },
  {
    id: 'property-tax-credit',
    question: 'What is the property tax credit for?',
    short: "It lowers the school tax on your home when that tax is high compared with your household income.",
    body: `<p>A home's value is not always a good measure of what its owners can afford to pay. The credit lets most resident homeowners pay school tax partly based on income instead. About two-thirds of resident homeowners in Vermont get one each year.</p>
<p>To qualify, you must file a <a href="${glossaryHref('homestead')}">Homestead Declaration</a>, have lived in Vermont all year, and have household income under the limit ($115,400 for 2025 income). You claim it on Form HS-122 and Schedule HI-144, usually with your income tax return by April 15. The State pays the credit to your town, and it shows on your bill as the "Education State Payment".</p>
<p>The homestead rates on this site's town pages are the rates before this credit. Under Acts 73 and 170, the credit is due to be replaced by an income-based homestead exemption in 2029-2030, alongside the new funding formula.</p>`,
    readMore: { href: `${RATE_PIECE}#part-6-income-sensitivity-or-why-your-neighbors-bill-is-different`, label: 'Income sensitivity, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, PTC_PAGE, AOE_EXPLAINED, TAX_BILL, AOE_TRANSFORMATION],
    asOf: CHECKED,
  },
  {
    id: 'credit-lag',
    question: 'Why did my property tax credit go down when my income dropped?',
    short: "Because the credit on this year's bill is based on last year's income, so a drop in income shows up a year later.",
    body: `<p>The Tax Department calls this the "lag" or "lookback". When you file in the spring, you report your household income from the year before. The credit worked out from that claim is applied to the <em>next</em> property tax bill. So any change in your income, your home's value or your town's rate takes about a year to reach your credit.</p>
<p>The credit can also shrink even when nothing about you changed. The income limit is recalculated every year, and when home values rise faster than incomes, the limit can fall: it was $128,000 for 2023 income and $115,400 for 2025 income. Credits also fade out gradually as income nears the limit. The homestead exemption planned for 2029-2030 is meant to remove this one-year delay.</p>`,
    readMore: { href: `${RATE_PIECE}#part-6-income-sensitivity-or-why-your-neighbors-bill-is-different`, label: 'Income sensitivity, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, PTC_PAGE, AOE_TRANSFORMATION],
    asOf: CHECKED,
  },
  {
    id: 'tax-up-budget-flat',
    question: 'Why did my school tax go up when our budget barely changed?',
    short: "Because your rate follows spending per student and statewide figures, not just your district's total budget.",
    body: `<p>Three things can raise your rate while the budget holds steady:</p>
<ul>
<li><strong>Fewer students.</strong> The rate follows <a href="${glossaryHref('perPupilSpending')}">spending per pupil</a>, not the total. The same budget spread over fewer students, or over fewer students who count extra in the <a href="${glossaryHref('weightedCount')}">weighted count</a>, means higher spending per pupil.</li>
<li><strong>Spending across the state.</strong> Every district draws on one Education Fund. Each year the Legislature sets the <a href="${glossaryHref('yield')}">yield</a> so property taxes raise what all approved budgets need, so spending growth elsewhere can raise your rate.</li>
<li><strong>Your town's CLA.</strong> If home prices in your town rise faster than listed values, compared with the rest of the state, the <a href="/faq/#cla">CLA</a> falls and your rate rises, with no change at the school.</li>
</ul>
<p>The <a href="/faq/#excess-spending">excess spending penalty</a> and a smaller <a href="/faq/#credit-lag">property tax credit</a> can add to this.</p>`,
    readMore: { href: `${RATE_PIECE}#part-3-the-yield-and-spend-more-pay-more`, label: 'The yield, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, AOE_EXPLAINED],
    asOf: CHECKED,
  },
  {
    id: 'excess-spending',
    question: 'Is there a penalty for districts that spend a lot per pupil?',
    short: 'Yes: for fiscal year 2027, spending above $16,470 per pupil is counted twice when the district\'s tax rate is worked out.',
    body: `<p>The line is the <a href="${glossaryHref('excessSpending')}">excess spending threshold</a>, and the Tax Department calls the extra tax the excess spending penalty. For fiscal year 2027 (July 1, 2026 to June 30, 2027) it is $16,470 per pupil: 118% of the statewide average spending per pupil in fiscal year 2025, adjusted for inflation.</p>
<p>Every dollar above the line is counted a second time. In the Tax Department's example, a district that approves $17,000 per pupil is $530 over, so its rate is worked out as if it spent $17,530. That raises the homestead rate in every town in the district.</p>
<p>Act 169 of 2026 lowers the line to 115.5% for fiscal year 2028, the budgets voted on in March 2027, and then a little each year to 112.5% in 2032. Payments on bonds that voters approved before July 1, 2026 are left out of the calculation.</p>`,
    readMore: { href: `${RATE_PIECE}#part-4-the-penalty-for-spending-too-much`, label: 'The penalty, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, AOE_TRANSFORMATION],
    asOf: CHECKED,
  },
  {
    id: 'budget-fails',
    question: 'If voters reject the school budget, what happens next?',
    short: 'The schools keep running for a while on limited stopgap money and borrowing, but that is not enough for a full year, so the district still needs voters to approve a budget.',
    body: `<p>If a district has no approved budget when the fiscal year starts on July 1, Vermont law gives it stopgap funding, but not enough to run for a full year. According to the Agency of Education:</p>
<ul>
<li>Without a budget by September, the district gets a quarter of the State's base amount per student in September, December and April. State aid for things like transportation and special education continues.</li>
<li>The district can borrow so it has up to 87% of last year's budget on hand. Borrowing gets harder as time passes, and its cost is paid by taxpayers.</li>
<li>Towns bill an interim school tax rate of $1.00, adjusted by the <a href="${glossaryHref('cla')}">CLA</a>. Once a budget passes, bills are corrected, and they usually go up.</li>
</ul>
<p>When a budget passes, the district's payments from the Education Fund are trued up to the approved amount.</p>`,
    readMore: { href: `${RATE_PIECE}#part-1-where-school-money-comes-from`, label: 'Where school money comes from, in "Where your school tax rate comes from"' },
    sources: [AOE_BUDGET],
    asOf: CHECKED,
  },
  {
    id: 'where-money-goes',
    question: 'Does my school tax money go to the State or stay in my town?',
    short: "It goes into the State's Education Fund, which pays for every district's voter-approved budget; the municipal part of your bill stays with your town.",
    body: `<p>The school part of your property tax is a State tax. It goes into one <a href="${glossaryHref('educationFund')}">Education Fund</a> along with other State revenue: all of the sales and use tax, a quarter of the meals and rooms tax, lottery profits and more. Property taxes make up about two-thirds of the fund.</p>
<p>The fund then pays each district its education spending: the budget its voters approved, minus the district's other revenue. The fund's size is not fixed in advance; it follows the approved budgets plus statewide programs.</p>
<p>No Vermont town could pay for its schools from the taxes on its own homes alone. Every town relies on the shared sales tax and the statewide tax on <a href="${glossaryHref('nonHomestead')}">non-homestead</a> property, about 25% and 40% of the fund. The municipal taxes for roads and town services are set and kept locally.</p>`,
    readMore: { href: `${RATE_PIECE}#part-1-where-school-money-comes-from`, label: 'Where school money comes from, in "Where your school tax rate comes from"' },
    sources: [AOE_EXPLAINED, TAX_RATE_FAQ],
    asOf: CHECKED,
  },
  {
    id: 'reappraisal',
    question: 'Does a town reappraisal raise my school taxes?',
    short: 'Not by itself: when listed values go up the rate comes down, so only homes whose value rises faster than the town average pay more.',
    body: `<p>A <a href="${glossaryHref('reappraisal')}">reappraisal</a> resets every listed value in town to current market prices. In that year the town's <a href="/faq/#cla">CLA</a> is set to 100% (Act 164 of 2026, Sec. 8), then adjusted by the statewide average like every other town's. Before the reappraisal, a low CLA was already pushing the town's rate up to make up for old values.</p>
<p>In the Tax Department's example, a home listed at $240,000 with a CLA of 60% pays the same $6,000 after it is relisted at $400,000 with a CLA of 100%. Homes whose value rises more than the town average pay more; homes that rise less pay less.</p>
<p>The property tax credit may fit less well in the reappraisal year and catches up the year after.</p>`,
    readMore: { href: `${RATE_PIECE}#part-5-the-cla-the-thing-that-makes-people-furious`, label: 'The CLA, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ],
    asOf: CHECKED,
  },
  {
    id: 'nonhomestead',
    question: 'Why do second homes and businesses pay a different rate?',
    short: 'Vermont has two school tax rates: one for the home you live in, which follows your district\'s spending, and one statewide rate for everything else.',
    body: `<p>A <a href="${glossaryHref('homestead')}">homestead</a> is the home a Vermont resident lives in and declares each year. Its rate follows what the local district votes to spend per pupil. Everything else is <a href="${glossaryHref('nonHomestead')}">non-homestead</a>: second homes, rentals, businesses and all other property. Its base rate is the same in every town, $1.643 per $100 of value for fiscal year 2027, set by the Legislature.</p>
<p>Both rates are then adjusted by the town's <a href="${glossaryHref('cla')}">CLA</a>, so the final numbers differ from town to town. If part of your home is rented or used for business, that part is taxed at the non-homestead rate.</p>
<p>The two rates are not always in the same order. In a district that spends more than $15,446 per pupil, the homestead rate is the higher one.</p>`,
    readMore: { href: `${RATE_PIECE}#part-2-there-are-two-rates-not-one`, label: 'Two rates, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, TAX_BILL, STATEWIDE_ADJ],
    asOf: CHECKED,
  },
  {
    id: 'homestead-declaration',
    question: 'Do I need to file a homestead declaration, and what if I miss it?',
    short: 'Yes, if you own and live in your Vermont home: without it the home is taxed at the non-homestead rate and you cannot get the property tax credit.',
    body: `<p>The Homestead Declaration, Form HS-122, tells the State the property is your main home. Every Vermont resident who owns their home and will live in it in the coming year must file one each year, usually with the income tax return by April 15. Without it, the home is billed at the <a href="${glossaryHref('nonHomestead')}">non-homestead</a> rate, and you cannot claim the <a href="/faq/#property-tax-credit">property tax credit</a>, which requires the declaration.</p>
<p>If you file late:</p>
<ul>
<li>After April 15, your town keeps $15 to issue a corrected bill.</li>
<li>If you declare by October 15, you can still claim the credit until the following March 15, minus a $150 fee.</li>
</ul>
<p>Separately, if the Tax Department tells your town that a homestead was never declared, the town may add a penalty of up to 3% or 8% of the education tax.</p>`,
    readMore: { href: `${RATE_PIECE}#part-2-there-are-two-rates-not-one`, label: 'Two rates, in "Where your school tax rate comes from"' },
    sources: [TAX_RATE_FAQ, HS_FAQ, MUNI_FAQ, PTC_PAGE],
    asOf: CHECKED,
  },
  {
    id: 'read-the-rate',
    question: 'How do I read "$1.50 per $100" and work out my own bill?',
    short: 'The rate is dollars of tax for each $100 of listed value, so multiply your listed value by the rate and divide by 100.',
    body: `<p>A rate of $1.50 per $100 means $1.50 of tax for every $100 your property is listed at. A home listed at $300,000 would owe $300,000 × 1.50 ÷ 100 = $4,500 in school tax. Education rates go to four decimal places, such as $1.7211.</p>
<p>Your bill has two columns. The <strong>education</strong> column uses the school rate, already adjusted by your town's <a href="${glossaryHref('cla')}">CLA</a>. The <strong>municipal</strong> column is your town's own rate for roads and services. The education total is shown before any credit. If you get the <a href="/faq/#property-tax-credit">property tax credit</a>, it appears as the "Education State Payment" and is subtracted. Households with income under $47,000 may also see a "Municipal State Payment" in the municipal column. What you owe is the two taxes minus any state payments.</p>`,
    readMore: { href: `${RATE_PIECE}#putting-it-together`, label: 'Putting it together, in "Where your school tax rate comes from"' },
    sources: [TAX_BILL, TAX_RATE_FAQ, MUNI_FAQ],
    asOf: CHECKED,
  },
  {
    id: 'low-rate-towns',
    question: 'Why do some well-off towns have low school tax rates?',
    short: "Because a town's school tax rate depends on how much its district spends per pupil, not on how much property the town has.",
    body: `<p>Before 1997, how much a town could raise for its schools depended on its property value. Act 60 ended that. Now the <a href="${glossaryHref('grandList')}">grand list</a>, the town's total property value, has no effect on its school tax rate. As the Tax Department puts it, towns that spend the same amount per pupil have the same rate before the CLA is applied, however much property they have.</p>
<p>So a low rate usually means the district spends less per pupil, has more students who count extra in the <a href="${glossaryHref('weightedCount')}">weighted count</a>, or sits in a town with a high <a href="${glossaryHref('cla')}">CLA</a>. Keep in mind the rate is per $100 of value: owners of expensive homes in a low-rate town can still pay large bills.</p>`,
    readMore: { href: '/explanations/vt-1-funding-history/#1997-act-60-the-first-big-fix', label: 'Act 60, in "How Vermont pays for schools"' },
    sources: [TAX_RATE_FAQ, AOE_EXPLAINED],
    asOf: CHECKED,
  },
  {
    id: 'renters',
    question: 'Do renters pay school taxes?',
    short: "Not directly: the landlord pays school tax on a rental at the non-homestead rate, and renters can claim the State's income-based Renter Credit.",
    body: `<p>A rental unit is taxed at the <a href="${glossaryHref('nonHomestead')}">non-homestead</a> rate, and the bill goes to the landlord. Renters don't get a school tax bill of their own. The sources used here don't say how much of that tax ends up in rent, so this page doesn't estimate it.</p>
<p>Renters can get help through the <strong>Renter Credit</strong>, a refundable credit based on income. You qualify if all of these are true:</p>
<ul>
<li>you lived in Vermont all of last year;</li>
<li>you rented for at least six months, not necessarily in a row;</li>
<li>your income is at or below the limit for your county and family size;</li>
<li>no one claims you as a dependent.</li>
</ul>
<p>The full credit is 10% of the federal fair market rent for your county and family size. File Form RCC-146 by April 15; no claims are accepted after October 15.</p>`,
    readMore: { href: glossaryHref('nonHomestead'), label: 'Non-homestead, in the glossary' },
    sources: [RENTER, TAX_BILL],
    asOf: CHECKED,
  },
  {
    id: 'act-73',
    question: 'What do Act 73 and Act 170 change, and will my school close or merge?',
    short: 'They start a shift toward larger districts and a new statewide funding formula, and many of the decisions, including mergers, still depend on further laws, reports and local votes.',
    body: `<p><a href="${glossaryHref('act73')}">Act 73</a> of 2025 set Vermont on a path to larger school districts, a <a href="${glossaryHref('foundationFormula')}">foundation formula</a> that funds each student at a base amount plus extra for some students, and a statewide tax rate. <a href="${glossaryHref('act170')}">Act 170</a> of 2026 changed how that happens:</p>
<ul>
<li><strong>Mergers are district-led.</strong> Every district must join a merger committee. Committees meet from October 2026 and report by September 2027.</li>
<li><strong>Voters decide.</strong> Proposed mergers go to voters in March 2028. Approved mergers take effect for the 2029-2030 school year.</li>
<li><strong>The new formula waits.</strong> It is set for July 1, 2029, only if the Legislature first passes more laws, including on special education funding and geographic cost differences.</li>
</ul>
<p>The laws also bring class size minimums. A district that has not merged by July 1, 2028 can still propose a merger, which the Legislature has the final say on. What happens to any one school is not settled yet.</p>`,
    readMore: { href: '/explanations/vt-3-what-happens-by-2028/', label: 'What happens between now and March 2028' },
    sources: [AOE_TRANSFORMATION],
    asOf: CHECKED,
  },
];
