# FAQ source log

Facts each FAQ answer may state, with the source and the line it rests on. All files were
fetched with `npm run vt:fetch` into `/workspace/scratch/faq-src/` (not committed). Checked
2026-11-29.

Short names used below:

- **TaxFAQ**: Tax Dept, Education Tax Rate Calculations FAQ, https://tax.vermont.gov/property/education-property-tax-rates/faqs
- **AOE-Explained**: AOE, "Vermont's Education Funding System Explained" (2024), https://education.vermont.gov/sites/aoe/files/documents/edu-vermont-education-funding-system-explained-2024.pdf
- **AOE-Budget**: AOE, "What Happens When a School Budget Doesn't Pass?" (revised Sept 18, 2026), https://education.vermont.gov/sites/aoe/files/documents/edu-memo-what-happens-when-a-budget-fails-2026.pdf
- **HS-FAQ**: Tax Dept, Homestead Declarations FAQ, https://tax.vermont.gov/property-owners/homestead-declaration/faqs
- **Muni-FAQ**: Tax Dept, Municipalities FAQ, https://tax.vermont.gov/municipal-officials/municipalities/faqs
- **TaxBill**: Tax Dept, Your Vermont Property Tax Bill, https://tax.vermont.gov/property/tax-bill
- **Renter**: Tax Dept, Renter Credit, https://tax.vermont.gov/renter-credit
- **PTC**: Tax Dept, Property Tax Credit, https://tax.vermont.gov/ptc
- **AOE-ET**: AOE, Education Transformation, https://education.vermont.gov/schools/school-governance/education-transformation

## cla

- The CLA ensures "each town is paying its fair share of education property tax to the state's Education Fund even if its grand list is not at 100% of fair market value." (TaxFAQ)
- Why: since Act 60 (1997) education money is pooled statewide; "If the grand list in a town did not reflect fair market value, then the town would have ended up sending more or less tax revenue than its fair share." (TaxFAQ)
- How: the yearly Equalization Study compares listed values with sale prices "for all the arm's length sales in the town over the prior three-year period." Under 100% means listed below sale prices. (TaxFAQ)
- "The CLA doesn't change property values, only the education tax rate in a town." (TaxFAQ)
- Since the 2025-2026 tax year, the town CLA is divided by the statewide average CLA (the Statewide Adjustment) before it is applied. The SA "does not impact how much education property tax towns send to the education fund or what property owners will owe." (TaxFAQ)
- Question wording: unchanged. Read more: vt-2, Part 5.

## property-tax-credit

- "About two-thirds of all resident homeowners in Vermont receive an income-based property tax credit each year." (TaxFAQ)
- Purpose: "Because property value is not always a good measure of a person's ability to pay, the state also makes some adjustments based on a household's income." Formerly "income sensitivity." (AOE-Explained, Q3 item 5)
- Eligibility: a homestead declared for the current year, domiciled in Vermont all year, owned and occupied as of April 1, household income under the limit. The limit for 2025 income is $115,400. (PTC)
- Claimed on Form HS-122 Section B plus Schedule HI-144, due with the income tax return (generally April 15). Maximums: $5,600 education, $2,400 municipal. (PTC)
- The credit appears on the bill as the "Education State Payment"; the State pays it to the town. (TaxBill)
- The rate shown on a bill is before the credit: "Your total Education Property Tax, before any property tax credit is subtracted." (TaxBill)
- Scheduled replacement: "The homestead exemption will replace the existing education property tax credit", taking effect "alongside the foundation formula and statewide education property tax in 2029-2030." (AOE-ET)
- Question wording: unchanged. Read more: vt-2, Part 6.

## credit-lag

- "you report your property taxes from the current property tax year ... and your household income from the prior calendar year." (TaxFAQ, "lag" or "lookback")
- "If the tax rates in your town change a lot, your property substantially changes in value, or your income situation changes, you will have to wait a year to get the property tax credit that reflects those changes because the credit is based on the prior year." (TaxFAQ)
- The credit lands on the following year's bill as "Education State Payments." (TaxFAQ)
- The income limit is recalculated each year and "When property appreciates faster than income ... this causes the upper income eligibility limit to decrease"; credits phase out near the limit. (TaxFAQ) The limit fell from $128,000 (2023) to $115,000 (2024) to $115,400 (2025). (PTC)
- The planned exemption is meant to eliminate "the one-year delay associated with the current system." (AOE-ET)
- Combined: TaxFAQ + PTC + AOE-ET. Question wording: unchanged. Read more: vt-2, Part 6.

## tax-up-budget-flat

- "The amount your town votes to spend per pupil (not in total) will determine the tax rate ... if the count of equalized pupils in your town declines, the tax rate may actually increase." (TaxFAQ)
- Statewide pooling: higher spending in other districts "can lead to higher statewide tax rates." (AOE-Explained, Q4 item 1) The yields are set each year "to generate enough property tax revenue to support the school budgets approved by voters." (TaxFAQ, FY27: homestead property yield $9,401, income yield $12,960.)
- The CLA: if values in a town rise faster than elsewhere, taxes go up even if the assessment hasn't changed. (AOE-Explained, Q4 item 2; current mechanism CLA ÷ SA per TaxFAQ.)
- Fewer students needing extra support lowers the weighted count. (AOE-Explained, Q4 item 3)
- Checked against TaxFAQ: AOE-Explained predates Act 73 and the SA, but all three reasons still hold in the 2026 TaxFAQ.
- Combined: AOE-Explained + TaxFAQ. Question wording: unchanged. Read more: vt-2, Part 3.

## excess-spending

- "for the 2026-2027 school year (FY27) the per pupil spending amount that triggers the penalty is $16,470. This figure is calculated as 118% of the average FY25 Vermont per pupil spending then adjusted for inflation to FY27." (TaxFAQ)
- Example: $17,000 approved → $530 over → $17,530 used in the rate calculation ("double counted"). (TaxFAQ)
- TaxFAQ says bonds approved before July 1, 2024 are excluded, but that is out of date: "Under Act 169, bond payments for bonds approved by voters prior to July 1, 2026, will not be included in excess spending calculations." (AOE-ET) The answer uses 2026.
- Schedule: "Fiscal Year 2027: 118% / Fiscal Year 2028: 115.5% / ... / Fiscal Year 2032 and thereafter: 112.5%" (AOE-ET, Act 169 of 2026). This agrees with vt-2 Part 4 ("walks it down to 115.5 percent, then 114.5 percent"), so there is no conflict.
- Name: TaxFAQ calls it the "excess spending penalty"; AOE-ET calls the line the "excess spending threshold".
- Combined: TaxFAQ + AOE-ET.
- Question wording: unchanged. Read more: vt-2, Part 4.

## budget-fails

- Districts without a budget by July 1 get interim funding, but it "does not equal a district's total operating budget." (AOE-Budget)
- No budget by September → one quarter of the base education amount per student in September, December and April (16 V.S.A. § 4011). Trued up once a budget passes (16 V.S.A. § 4028). (AOE-Budget)
- Categorical aid (transportation, special education, etc.) continues. (AOE-Budget)
- Interim tax rate: $1.00 adjusted for the CLA; bills are trued up later and "Taxpayers will likely see an increase" (32 V.S.A. § 5402). (AOE-Budget)
- Districts can borrow so they have 87% of last year's budget on hand (16 V.S.A. § 566); "Borrowing has a cost and that debt will be paid by taxpayers." (AOE-Budget)
- The board brings a revised budget to another vote: implied ("At some point, the district must have a budget"); the memo does not describe revote procedure. The answer says the board must bring a budget voters approve, without describing procedure.
- Question wording: unchanged. Read more: vt-2, Part 1.

## where-money-goes

- The Education Fund "is not a pre-existing pool of money ... it's the annual sum of all the approved budgets." (AOE-Explained, Q2)
- About two-thirds comes from State property taxes, the rest from other taxes (sales and use tax, 25% of meals and rooms, lottery, a third of purchase and use tax, others). (AOE-Explained, Q2)
- "there are no Vermont towns that can pay for their education spending through the revenue generated from their homestead grand list alone." Sales and use tax is about 25% of the Education Fund and nonhomestead property tax about 40%. (TaxFAQ)
- Municipal taxes stay with the town and are set locally. (TaxFAQ)
- Combined: AOE-Explained + TaxFAQ. Question wording: unchanged. Read more: vt-2, Part 1.

## reappraisal

- "Owners of properties that increase more than the town average (on a percentage basis) will pay more, owners of properties increasing less than the average will pay less." (TaxFAQ)
- Worked example: $240,000 at CLA 60% → $400,000 at CLA 100%, same $6,000 tax. (TaxFAQ)
- "In the year of the reappraisal, CLA of a reappraisal town is automatically set at 100%, per Sec. 8 of Act 164 of 2026. The reappraisal CLA calculated will also be adjusted by the statewide adjustment (SA)." (TaxFAQ)
- The credit may line up less well in the reappraisal year, and "property owners will see the appropriate credit the following year." (TaxFAQ)
- Question wording: unchanged. Read more: vt-2, Part 5.

## nonhomestead

- Two education rates: homestead (reflects what the community voted to spend) and nonhomestead (a uniform statewide rate, applied to "businesses, rentals, and second homes"). Both are adjusted by the CLA. (Tax Dept, Statewide Adjustment page, https://tax.vermont.gov/statewide-adjustment; file in faq-src.)
- FY27 statewide nonhomestead rate: $1.643 per $100 before CLA ÷ SA. "The base rate for nonhomestead property is the same for all towns." (TaxFAQ)
- Set by the Legislature with the yields to raise what voter-approved budgets need. (TaxFAQ)
- Homestead rate is higher than nonhomestead above $15,446 per pupil in FY27. (TaxFAQ)
- "If the property is not your primary residence, you cannot declare it as your homestead." Mixed-use homesteads are split between the two rates. (TaxBill)
- Combined: TaxFAQ + TaxBill + Statewide Adjustment page. Question wording: unchanged. Read more: vt-2, Part 2.

## homestead-declaration

- "A Homestead Declaration, Form HS-122, must be filed each year by any Vermont resident who owns their property and will occupy it as their domicile in the coming year." It sets the homestead rate (instead of nonhomestead). (TaxFAQ)
- The declaration is "a prerequisite to filing a Property Tax Credit." (HS-FAQ)
- Rented portions are reported and taxed at the nonhomestead rate. (HS-FAQ, TaxBill)
- Late: "When a claim is filed after April 15 the municipality retains $15 for the cost of issuing a new bill." A town may impose a penalty of up to 3% or 8% of the education tax for not declaring (32 V.S.A. § 5410). (Muni-FAQ)
- A credit can still be claimed until March 15 of the following year if the declaration is filed by October 15, with a $150 processing fee. (PTC)
- Combined: TaxFAQ + HS-FAQ + Muni-FAQ + PTC. Question wording: unchanged. Read more: vt-2, Part 2.

## read-the-rate

- Rates are per $100 of property value; tax = rate × value ÷ 100 (TaxFAQ's reappraisal example: "Actual Rate x Value / 100").
- Education rates are rounded at the 4th decimal (e.g. $1.7211); towns "may continue to round the municipal rate". (Muni-FAQ)
- Households with income under $47,000 can also get a municipal credit, shown as "Municipal State Payment" in the municipal column. (TaxFAQ)
- The bill has an education column and a municipal column; the education total is shown "before any property tax credit is subtracted"; the Education State Payment is the credit; net total = municipal + education − state payment. (TaxBill)
- The final rate is the district rate divided by CLA ÷ SA. (TaxFAQ)
- Combined: TaxBill + TaxFAQ + Muni-FAQ. Question wording: unchanged. Read more: vt-2, "Putting it together".

## low-rate-towns

- "Does the tax rate in my town depend on the size of our grand list? No." Since Act 60, "A town's homestead rate depends on how much per pupil spending it votes for but is unrelated to how much property tax base is in the town ... towns that spend the same amount per pupil will have the same tax rate (before the CLA is applied)." (TaxFAQ)
- A rate is per $100, so a town with high-value homes can still have a low rate while bills are large. (Inference from TaxFAQ rate math, stated as such in the answer.)
- Other factors: weighted pupils (AOE-Explained, Q3 item 2) and CLA (TaxFAQ).
- Combined: TaxFAQ + AOE-Explained. Question wording: unchanged. Read more: vt-1.

## renters

- Renters don't receive an education property tax bill; the landlord's rental property is taxed at the nonhomestead rate (TaxBill: rental use shows as nonhomestead). Whether a landlord passes the tax on in rent is not stated by any source, so the answer doesn't claim it.
- "The Renter Credit is a refundable tax credit for Vermont renters, based on income." Eligibility: lived in Vermont all of the past year, rented at least six months, income at or below the limit (65% of county median by family size), not someone's dependent. (Renter)
- Credit amount: 10% of HUD fair market rent for your family size and county. (Renter)
- Dates: the page's table says "Due Date April 15, 2026 / Final Date Accepted October 15, 2026", while its text says "Renter Credit claims are due October 15; we do not accept late filings." The answer follows the table (file by April 15; nothing accepted after October 15).
- Combined: Renter + TaxBill. Question wording: unchanged. Read more: glossary, Non-homestead.

## act-73

- "Act 73 established a process for Vermont to transition to a reimagined system of public education featuring larger school districts, a weighted student funding formula, and a statewide tax rate." (AOE-ET)
- "Act 170 shifts away from the state-directed redistricting process established in Act 73 and establishes a district-led merger process." Every district must take part in a merger committee; "Voters in each district will have final say." (AOE-ET)
- "Merger committees will begin meeting by October 2026 and will provide recommendations by September 2027. Any recommended mergers will be voted on in March 2028 and, if approved, will go into effect for the 2029-2030 school year." (AOE-ET)
- Foundation formula: "July 1, 2029: Foundation Formula Takes Effect — Assuming contingencies are met"; the Legislature must first enact legislation on CTE, special education funding, sparsity and more. (AOE-ET)
- Conditions for the formula include CTE, special education funding, secondary student weighting, geographic cost differences, pre-K funding, and legacy contracts and debt. (AOE-ET)
- Closure: no source says whether the laws close schools. AOE-ET lists "class size minimums" and a process for "eligible school districts" (not merged by July 1, 2028), where "the General Assembly ... will have final authority." So the answer makes no closure claim, and says what happens to any one school is not settled.
- Combined: AOE-ET only (the answer no longer leans on vt-3). Question wording: changed per owner to "What do Act 73 and Act 170 change, and will my school close or merge?" Read more: vt-3.
