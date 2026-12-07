import { prisma } from "@repo/database";
import { decryptSecret, encryptSecret } from "@repo/security/crypto";
import { recordFunctionAudit } from "../audit";
import { ENV_VAR_LIMITS, envVarNameProblem } from "../definition";
import { FunctionsError } from "../errors";
import { type FunctionScope, getFunction } from "./functions";

/** What the API shows of a variable: a secret's value never. */
export interface EnvVarSummary {
  name: string;
  secret: boolean;
  updatedAt: Date;
  /** Who set the current value, when known. */
  updatedById: string | null;
  /** A plain variable's value; null for a secret. */
  value: string | null;
}

const SUMMARY_SELECT = {
  name: true,
  secret: true,
  updatedAt: true,
  updatedById: true,
  valueEncrypted: true,
} as const;

const summaryOf = ({
  valueEncrypted,
  ...row
}: {
  name: string;
  secret: boolean;
  updatedAt: Date;
  updatedById: string | null;
  valueEncrypted: string;
}): EnvVarSummary => ({
  ...row,
  value: row.secret ? null : decryptSecret(valueEncrypted),
});

/**
 * Whether a set leaves the variable secret: a new one is secret unless asked
 * otherwise, an existing one keeps its kind. A secret never becomes plain,
 * since that would show a value that was meant to stay hidden.
 */
const secretAfterSet = (
  existing: { secret: boolean } | null,
  secret: boolean | undefined
): boolean => {
  if (existing?.secret && secret === false) {
    throw new FunctionsError(
      "INVALID_ENV_VAR",
      "A secret can't be made plain. Delete it and add it again as a plain variable."
    );
  }
  return secret ?? existing?.secret ?? true;
};

const envVarNotFound = () =>
  new FunctionsError("ENV_VAR_NOT_FOUND", "Variable not found.");

const assertValidEnvVar = (name: string, value: string) => {
  const problem = envVarNameProblem(name);
  if (problem) {
    throw new FunctionsError("INVALID_ENV_VAR", problem);
  }
  if (value.length === 0) {
    throw new FunctionsError("INVALID_ENV_VAR", "Enter a value.");
  }
  if (Buffer.byteLength(value, "utf8") > ENV_VAR_LIMITS.valueBytes) {
    throw new FunctionsError(
      "INVALID_ENV_VAR",
      `A value can hold at most ${ENV_VAR_LIMITS.valueBytes / 1024} KB.`
    );
  }
};

/** A function's variable names, alphabetically. */
export const listEnvVars = async (
  scope: FunctionScope
): Promise<EnvVarSummary[]> => {
  const fn = await getFunction(scope);
  const rows = await prisma.codeFunctionEnvVar.findMany({
    orderBy: { name: "asc" },
    select: SUMMARY_SELECT,
    where: { functionId: fn.id },
  });
  return rows.map(summaryOf);
};

/** Creates or replaces a variable; the value is stored encrypted. */
export const setEnvVar = async (
  input: FunctionScope & {
    actorId: string;
    name: string;
    secret?: boolean | undefined;
    value: string;
  }
): Promise<EnvVarSummary> => {
  assertValidEnvVar(input.name, input.value);
  const fn = await getFunction(input);
  const valueEncrypted = encryptSecret(input.value);
  return prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT 1 FROM "code_function" WHERE "id" = ${fn.id} FOR UPDATE`;
    const existing = await db.codeFunctionEnvVar.findUnique({
      select: { secret: true },
      where: { functionId_name: { functionId: fn.id, name: input.name } },
    });
    const secret = secretAfterSet(existing, input.secret);
    if (!existing) {
      const count = await db.codeFunctionEnvVar.count({
        where: { functionId: fn.id },
      });
      if (count >= ENV_VAR_LIMITS.variables) {
        throw new FunctionsError(
          "INVALID_ENV_VAR",
          `A function can have at most ${ENV_VAR_LIMITS.variables} variables.`
        );
      }
    }
    const saved = await db.codeFunctionEnvVar.upsert({
      create: {
        functionId: fn.id,
        name: input.name,
        secret,
        updatedById: input.actorId,
        valueEncrypted,
      },
      select: SUMMARY_SELECT,
      update: { secret, updatedById: input.actorId, valueEncrypted },
      where: { functionId_name: { functionId: fn.id, name: input.name } },
    });
    await recordFunctionAudit(db, {
      action: "function.env.set",
      actorId: input.actorId,
      metadata: {
        created: !existing,
        name: fn.name,
        secret,
        variable: input.name,
      },
      organizationId: fn.organizationId,
      targetId: fn.id,
      targetType: "CodeFunction",
    });
    return summaryOf(saved);
  });
};

export const deleteEnvVar = async (
  input: FunctionScope & { actorId: string; name: string }
): Promise<void> => {
  const fn = await getFunction(input);
  await prisma.$transaction(async (db) => {
    const deleted = await db.codeFunctionEnvVar.deleteMany({
      where: { functionId: fn.id, name: input.name },
    });
    if (deleted.count === 0) {
      throw envVarNotFound();
    }
    await recordFunctionAudit(db, {
      action: "function.env.deleted",
      actorId: input.actorId,
      metadata: { name: fn.name, variable: input.name },
      organizationId: fn.organizationId,
      targetId: fn.id,
      targetType: "CodeFunction",
    });
  });
};

/** An organization's global variable names, alphabetically. */
export const listGlobalEnvVars = async (
  organizationId: string
): Promise<EnvVarSummary[]> => {
  const rows = await prisma.codeFunctionGlobalEnvVar.findMany({
    orderBy: { name: "asc" },
    select: SUMMARY_SELECT,
    where: { organizationId },
  });
  return rows.map(summaryOf);
};

/**
 * Creates or replaces a variable every function of the organization reads;
 * the value is stored encrypted.
 */
export const setGlobalEnvVar = async (input: {
  actorId: string;
  name: string;
  organizationId: string;
  secret?: boolean | undefined;
  value: string;
}): Promise<EnvVarSummary> => {
  assertValidEnvVar(input.name, input.value);
  const { organizationId } = input;
  const valueEncrypted = encryptSecret(input.value);
  const saved = await prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT 1 FROM "organization" WHERE "id" = ${organizationId} FOR UPDATE`;
    const existing = await db.codeFunctionGlobalEnvVar.findUnique({
      select: { secret: true },
      where: { organizationId_name: { name: input.name, organizationId } },
    });
    const secret = secretAfterSet(existing, input.secret);
    if (!existing) {
      const count = await db.codeFunctionGlobalEnvVar.count({
        where: { organizationId },
      });
      if (count >= ENV_VAR_LIMITS.variables) {
        throw new FunctionsError(
          "INVALID_ENV_VAR",
          `An organization can have at most ${ENV_VAR_LIMITS.variables} global variables.`
        );
      }
    }
    const row = await db.codeFunctionGlobalEnvVar.upsert({
      create: {
        name: input.name,
        organizationId,
        secret,
        updatedById: input.actorId,
        valueEncrypted,
      },
      select: SUMMARY_SELECT,
      update: { secret, updatedById: input.actorId, valueEncrypted },
      where: { organizationId_name: { name: input.name, organizationId } },
    });
    await recordFunctionAudit(db, {
      action: "function.global_env.set",
      actorId: input.actorId,
      metadata: { created: !existing, secret, variable: input.name },
      organizationId,
      targetId: organizationId,
      targetType: "Organization",
    });
    return row;
  });
  return summaryOf(saved);
};

export const deleteGlobalEnvVar = async (input: {
  actorId: string;
  name: string;
  organizationId: string;
}): Promise<void> => {
  const { organizationId } = input;
  await prisma.$transaction(async (db) => {
    const deleted = await db.codeFunctionGlobalEnvVar.deleteMany({
      where: { name: input.name, organizationId },
    });
    if (deleted.count === 0) {
      throw envVarNotFound();
    }
    await recordFunctionAudit(db, {
      action: "function.global_env.deleted",
      actorId: input.actorId,
      metadata: { variable: input.name },
      organizationId,
      targetId: organizationId,
      targetType: "Organization",
    });
  });
};

/**
 * The variables for one run, decrypted: the organization's global variables,
 * then the function's own, which take the place of a global one of the same
 * name. `plainNames` are the ones whose values need not be scrubbed from
 * what the run stores. Never store the variables.
 */
export const loadEnvForRun = async (fn: {
  id: string;
  organizationId: string;
}): Promise<{
  plainNames: string[];
  variables: Record<string, string>;
}> => {
  const select = { name: true, secret: true, valueEncrypted: true } as const;
  const [globals, own] = await Promise.all([
    prisma.codeFunctionGlobalEnvVar.findMany({
      select,
      where: { organizationId: fn.organizationId },
    }),
    prisma.codeFunctionEnvVar.findMany({
      select,
      where: { functionId: fn.id },
    }),
  ]);
  const winners = new Map(
    [...globals, ...own].map((row) => [row.name, row] as const)
  );
  const rows = [...winners.values()];
  return {
    plainNames: rows.filter((row) => !row.secret).map((row) => row.name),
    variables: Object.fromEntries(
      rows.map((row) => [row.name, decryptSecret(row.valueEncrypted)])
    ),
  };
};
