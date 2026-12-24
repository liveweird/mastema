import { test as base, expect } from '@playwright/test';

interface Strictness {
  /**
   * The errors that a test causes on purpose: at least one must happen, and no other may. Set it
   * with `test.use` for that test alone.
   */
  readonly expectedErrors: RegExp | null;
  readonly noPageErrors: undefined;
}

/** Every test fails on a console error or an uncaught error in the page. */
export const test = base.extend<Strictness>({
  expectedErrors: [null, { option: true }],
  noPageErrors: [
    async ({ page, expectedErrors }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(undefined);
      const surprises = errors.filter((error) => !expectedErrors?.test(error));
      expect(surprises).toEqual([]);
      if (expectedErrors) expect(errors, 'the expected errors').not.toEqual([]);
    },
    { auto: true },
  ],
});
