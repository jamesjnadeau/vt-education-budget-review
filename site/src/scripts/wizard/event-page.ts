/**
 * Which wizard page sent an analytics event. A wizard page names itself with `data-page` on
 * `[data-wizard]`; every event it sends carries that id as `page`, so the what-if pages and
 * Combine districts can be told apart while the events keep their names. A page without an
 * id sends its properties as they are.
 */

export type EventProperties = Record<string, string | number | boolean>;

/** The properties with `page` added when the wizard names a page. The input is not changed. */
export function withWizardPage(properties: EventProperties | undefined, page: string | undefined): EventProperties | undefined {
  return page ? { ...properties, page } : properties;
}
