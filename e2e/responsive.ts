import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/** Smallest touch target, in CSS pixels, on each side (Apple and WCAG 2.5.5). */
export const MIN_TARGET_PX = 44;
/** Smallest text size, in CSS pixels. */
export const MIN_TEXT_PX = 12;

export type LayoutReport = { overflowPx: number; smallTargets: string[]; tinyTexts: string[] };

/**
 * Measures the page as a finger and an eye would: how much wider than the screen it is, the
 * tappable elements smaller than MIN_TARGET_PX, and the texts smaller than MIN_TEXT_PX.
 * `scope` limits the last two to an element, for instance an open panel.
 */
export async function inspectLayout(page: Page, scope = "body"): Promise<LayoutReport> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(
    ({ scope, minTarget, minText }) => {
      const root = document.querySelector(scope) ?? document.body;
      const describe = (el: Element) => {
        const r = el.getBoundingClientRect();
        const text = (el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 30);
        return `${Math.round(r.width)}x${Math.round(r.height)} ${el.tagName.toLowerCase()} "${text}"`;
      };
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      };
      const exempt = (el: Element) => el.closest('[aria-hidden="true"], .sr-only') !== null;
      // A link inside running text (WCAG "inline" exception): its parent has text of its own.
      const inline = (el: Element) =>
        el.tagName === "A" &&
        el.parentElement !== null &&
        [...el.parentElement.childNodes].some((n) => n !== el && n.nodeType === Node.TEXT_NODE && n.textContent?.trim());

      const smallTargets: string[] = [];
      const selector =
        "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=radio], [role=checkbox], [role=tab]";
      for (const el of root.querySelectorAll(selector)) {
        if (exempt(el) || inline(el) || !visible(el)) continue;
        // A checkbox or a radio is tapped through its label.
        const target = (el as HTMLInputElement).type === "checkbox" || (el as HTMLInputElement).type === "radio" ? (el.closest("label") ?? el) : el;
        const r = target.getBoundingClientRect();
        if (r.width < minTarget || r.height < minTarget) smallTargets.push(describe(target));
      }

      const tinyTexts: string[] = [];
      for (const el of root.querySelectorAll("*")) {
        if (el.closest("svg") || exempt(el) || !visible(el)) continue;
        const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (ownText && size < minText) tinyTexts.push(`${size}px ${describe(el)}`);
      }

      const html = document.documentElement;
      return { overflowPx: html.scrollWidth - html.clientWidth, smallTargets: [...new Set(smallTargets)], tinyTexts: [...new Set(tinyTexts)] };
    },
    { scope, minTarget: MIN_TARGET_PX, minText: MIN_TEXT_PX },
  );
}

/**
 * Fails when the page is wider than the screen; with `touch`, also on targets under 44 px and
 * texts under 12 px (`checks` narrows that to one of the two). Messages start with the page path.
 */
export async function expectGoodLayout(
  page: Page,
  opts: { touch: boolean; scope?: string; checks?: Array<"targets" | "text"> },
): Promise<void> {
  const report = await inspectLayout(page, opts.scope);
  const where = new URL(page.url()).pathname + (opts.scope ? ` ${opts.scope}` : "");
  expect.soft(report.overflowPx, `${where} : largeur`).toBe(0);
  if (!opts.touch) return;
  const checks = opts.checks ?? ["targets", "text"];
  if (checks.includes("targets")) expect.soft(report.smallTargets, `${where} : cibles < ${MIN_TARGET_PX} px`).toEqual([]);
  if (checks.includes("text")) expect.soft(report.tinyTexts, `${where} : textes < ${MIN_TEXT_PX} px`).toEqual([]);
}
