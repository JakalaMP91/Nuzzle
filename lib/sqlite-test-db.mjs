import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function sqliteTestDb(migrations) {
  const sql = new DatabaseSync(":memory:");
  for (const name of migrations) sql.exec(readFileSync(new URL("../drizzle/" + name, import.meta.url), "utf8"));
  const db = {
    prepare(query) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        async first() { return sql.prepare(query).get(...params) ?? null; },
        async run() { return sql.prepare(query).run(...params); },
        async all() { return { results: sql.prepare(query).all(...params) }; },
      };
    },
    async batch(statements) {
      sql.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { sql, db };
}
