import type { apiClient } from "@repo/api/client";

export type SqlResult = Awaited<
  ReturnType<typeof apiClient.databaseConnections.query>
>["data"];
export type DatabaseTable = Awaited<
  ReturnType<typeof apiClient.databaseConnections.tables>
>["data"]["tables"][number];

const quoteIdentifier = (name: string) => `"${name.replaceAll('"', '""')}"`;

export const previewQuery = (table: DatabaseTable) => {
  const keys = table.columns
    .filter((column) => column.keyPosition !== null)
    .sort((a, b) => Number(a.keyPosition) - Number(b.keyPosition))
    .map((column) => quoteIdentifier(column.name));
  const target = `${quoteIdentifier(table.schema)}.${quoteIdentifier(table.name)}`;
  const order = keys.length ? `\nORDER BY ${keys.join(", ")}` : "";
  return `SELECT * FROM ${target}${order}\nLIMIT 100;`;
};

export const resultSummary = (result: SqlResult) => {
  const { command, rowCount, rows, truncated } = result;
  const count = rowCount ?? rows.length;
  const affected = ["INSERT", "UPDATE", "DELETE", "MERGE"].includes(command);
  if (!(affected || result.fields.length)) {
    return `${command} completed`;
  }
  const noun = count === 1 ? "row" : "rows";
  const suffix = affected ? " affected" : "";
  return `${count.toLocaleString()} ${noun}${suffix}${truncated ? ` · Showing first ${rows.length.toLocaleString()}` : ""}`;
};
