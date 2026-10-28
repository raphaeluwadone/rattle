import postgres from 'postgres'

export type Sql = postgres.Sql

export function createSql(url: string): Sql {
  return postgres(url, {
    max: 10,
    onnotice: () => {},
    // Keep `date` columns as YYYY-MM-DD strings instead of shifting them through JS Date.
    types: {
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    },
  })
}
