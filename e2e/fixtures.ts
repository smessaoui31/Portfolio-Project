import { test as base } from "@playwright/test";

const octet = () => 1 + Math.floor(Math.random() * 254);

/**
 * Every test comes from its own client address, as real customers do, so the per-address
 * limits of orders and sign-ins never block one test because of another.
 */
export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide) => {
    await provide({ ...extraHTTPHeaders, "x-real-ip": `10.${octet()}.${octet()}.${octet()}` });
  },
});

export { expect } from "@playwright/test";
