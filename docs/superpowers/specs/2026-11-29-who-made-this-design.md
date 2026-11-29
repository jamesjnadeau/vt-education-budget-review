# Who made this page (short design)

**Intent:** A main-nav page where the site's author explains who he is and why he built it, with a contact form, so visitors can trust the work and reach him.

**Goals:** nav link "Who made this" after Explanations; author's text as Markdown (`site/src/copy/who-made-this.md`); Netlify contact form on the same page.
**Non-goals:** a second form; changes to the document-intake form (`/contribute/`).
**Anti-goal:** implying the State of Vermont endorses the site, so the "not the State's opinion" note shows at the top as well as in the text.

**Approaches considered:** (1) move the existing form to the new page, keep the Netlify form name `contact`, redirect `/contact/` (chosen: the existing email notification keeps working, one contact route); (2) keep `/contact/` and add a second form `who-made-this` (two forms, a second notification to set up).

**Calls made:** spelling/grammar fixes only, wording unchanged; footer "Contact" link now reads "Who made this"; thanks page moved to `/who-made-this/thanks/`; `/contact/` and `/contact/thanks/` redirect via Astro `redirects`.
