import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Files share one database, so run them one at a time.
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://rattle:rattle@127.0.0.1:5434/rattle_test',
    },
  },
})
