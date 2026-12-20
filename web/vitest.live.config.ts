// Config for the live tests that talk to a local model (no key, no cost).
// Wire it with this line in package.json "scripts":
//   "test:live": "vitest run --config vitest.live.config.ts"
// The default `npm test` does not set FOURFOLD_LIVE, so the live files skip themselves there.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/providers/live/**/*.live.test.ts"],
    env: { FOURFOLD_LIVE: "1" },
    testTimeout: 600_000,
    hookTimeout: 30_000,
  },
});
