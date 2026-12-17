import { prisma } from "@repo/database";
import { recordDatabaseAudit } from "./audit";
import {
  type DatabaseConnectionRecord,
  openConnection,
} from "./connections/connections";
import { DatabaseToolsError } from "./errors";
import { redactSecrets } from "./redact";

const LIMITS = { maxBytes: 2 * 1024 * 1024, maxRows: 1000, timeoutMs: 30_000 };

// Include composite primary keys in key order, independent of column order.
// Only return tables and views visible to the saved role, outside system schemas.
const CATALOG_SQL = `
SELECT n.nspname AS schema, c.relname AS name,
       CASE c.relkind WHEN 'v' THEN 'View' WHEN 'm' THEN 'Materialized view'
            ELSE 'Table' END AS kind,
       COALESCE((
         SELECT json_agg(json_build_object(
           'name', a.attname,
           'type', pg_catalog.format_type(a.atttypid, a.atttypmod),
           'keyPosition', array_position(pk.conkey, a.attnum)
         ) ORDER BY a.attnum)
         FROM pg_catalog.pg_attribute a
         WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
       ), '[]') AS columns
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_constraint pk ON pk.conrelid = c.oid AND pk.contype = 'p'
WHERE c.relkind IN ('r','p','v','m','f')
  AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
  AND pg_catalog.has_schema_privilege(n.oid, 'USAGE')
  AND pg_catalog.has_table_privilege(c.oid, 'SELECT, INSERT, UPDATE, DELETE')
ORDER BY (n.nspname = 'public') DESC, n.nspname, c.relname`;

export const listDatabaseTables = async (
  connection: DatabaseConnectionRecord
) => {
  const { adapter, target } = openConnection(connection);
  const [result] = await adapter.query(
    target,
    [{ params: [], sql: CATALOG_SQL }],
    {
      ...LIMITS,
      maxRows: 5000,
      maxBytes: 5 * 1024 * 1024,
      readOnly: true,
    }
  );
  if (!result) {
    throw new DatabaseToolsError(
      "QUERY_FAILED",
      "Could not read the database catalog."
    );
  }
  return { tables: result.rows, truncated: result.truncated };
};

// A usability check to exclude session commands, COPY streams and transaction
// control. Access is enforced by the PostgreSQL role and BEGIN READ ONLY.
const SUPPORTED =
  /^(?:SELECT|WITH|VALUES|TABLE|EXPLAIN|SHOW|INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|COMMENT)\b/i;
const LEADING_COMMENT = /^(?:--[^\r\n]*|\/\*[\s\S]*?\*\/)/;

const checkStatement = (sql: string) => {
  let text = sql.trimStart();
  while (LEADING_COMMENT.test(text)) {
    text = text.replace(LEADING_COMMENT, "").trimStart();
  }
  if (!SUPPORTED.test(text) || sql.includes("\0")) {
    throw new DatabaseToolsError(
      "QUERY_FAILED",
      "Run one query, data change or schema change. Session commands and COPY are unavailable."
    );
  }
};

export const runDatabaseQuery = async (input: {
  actorId: string;
  connection: DatabaseConnectionRecord;
  sql: string;
  write: boolean;
}) => {
  const { actorId, connection, sql, write } = input;
  checkStatement(sql);
  const { adapter, secrets, target } = openConnection(connection);
  // Log the request first. An audit failure must never make a committed
  // statement look like it failed and should be sent again.
  await recordDatabaseAudit(prisma, {
    action: "database.query.requested",
    actorId,
    metadata: {
      environment: connection.environment,
      name: connection.name,
      write,
    },
    organizationId: connection.organizationId,
    targetId: connection.id,
    targetType: "DatabaseConnection",
  });
  const start = performance.now();
  try {
    const [result] = await adapter.query(target, [{ params: [], sql }], {
      ...LIMITS,
      grid: true,
      readOnly: !write,
    });
    if (!result?.command) {
      throw new DatabaseToolsError("QUERY_FAILED", "No command was executed.");
    }
    return {
      ...result,
      elapsedMs: Math.round(performance.now() - start),
      rows: result.rows as (string | null)[][],
    };
  } catch (error) {
    if (error instanceof DatabaseToolsError) {
      throw new DatabaseToolsError(
        error.failure,
        redactSecrets(error.message, secrets).slice(0, 2000)
      );
    }
    throw error;
  }
};
