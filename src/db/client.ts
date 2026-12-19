import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";

export async function withDatabase<T>(run: (db: LibSQLDatabase) => Promise<T>) {
  const client = createClient({ url: `file:${process.env.DB_FILE_NAME || "./indomitus.db"}` });
  try {
    return await run(drizzle(client));
  } finally {
    client.close();
  }
}
