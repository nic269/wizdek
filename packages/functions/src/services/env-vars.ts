import { prisma } from "@repo/database";
import { decryptSecret, encryptSecret } from "@repo/security/crypto";
import { recordFunctionAudit } from "../audit";
import { ENV_VAR_LIMITS, envVarNameProblem } from "../definition";
import { FunctionsError } from "../errors";
import { type FunctionScope, getFunction } from "./functions";

/** What the API shows of a variable: never its value. */
export interface EnvVarSummary {
  name: string;
  updatedAt: Date;
}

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
  return prisma.codeFunctionEnvVar.findMany({
    orderBy: { name: "asc" },
    select: { name: true, updatedAt: true },
    where: { functionId: fn.id },
  });
};

/** Creates or replaces a variable; the value is stored encrypted. */
export const setEnvVar = async (
  input: FunctionScope & { actorId: string; name: string; value: string }
): Promise<EnvVarSummary> => {
  assertValidEnvVar(input.name, input.value);
  const fn = await getFunction(input);
  const valueEncrypted = encryptSecret(input.value);
  return prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT 1 FROM "code_function" WHERE "id" = ${fn.id} FOR UPDATE`;
    const existing = await db.codeFunctionEnvVar.findUnique({
      select: { id: true },
      where: { functionId_name: { functionId: fn.id, name: input.name } },
    });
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
        updatedById: input.actorId,
        valueEncrypted,
      },
      select: { name: true, updatedAt: true },
      update: { updatedById: input.actorId, valueEncrypted },
      where: { functionId_name: { functionId: fn.id, name: input.name } },
    });
    await recordFunctionAudit(db, {
      action: "function.env.set",
      actorId: input.actorId,
      metadata: { created: !existing, name: fn.name, variable: input.name },
      organizationId: fn.organizationId,
      targetId: fn.id,
      targetType: "CodeFunction",
    });
    return saved;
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
export const listGlobalEnvVars = (
  organizationId: string
): Promise<EnvVarSummary[]> =>
  prisma.codeFunctionGlobalEnvVar.findMany({
    orderBy: { name: "asc" },
    select: { name: true, updatedAt: true },
    where: { organizationId },
  });

/**
 * Creates or replaces a variable every function of the organization reads;
 * the value is stored encrypted.
 */
export const setGlobalEnvVar = async (input: {
  actorId: string;
  name: string;
  organizationId: string;
  value: string;
}): Promise<EnvVarSummary> => {
  assertValidEnvVar(input.name, input.value);
  const { organizationId } = input;
  const valueEncrypted = encryptSecret(input.value);
  const saved = await prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT 1 FROM "organization" WHERE "id" = ${organizationId} FOR UPDATE`;
    const existing = await db.codeFunctionGlobalEnvVar.findUnique({
      select: { id: true },
      where: { organizationId_name: { name: input.name, organizationId } },
    });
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
        updatedById: input.actorId,
        valueEncrypted,
      },
      select: { name: true, updatedAt: true },
      update: { updatedById: input.actorId, valueEncrypted },
      where: { organizationId_name: { name: input.name, organizationId } },
    });
    await recordFunctionAudit(db, {
      action: "function.global_env.set",
      actorId: input.actorId,
      metadata: { created: !existing, variable: input.name },
      organizationId,
      targetId: organizationId,
      targetType: "Organization",
    });
    return row;
  });
  return saved;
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

const decrypted = (rows: { name: string; valueEncrypted: string }[]) =>
  Object.fromEntries(
    rows.map(({ name, valueEncrypted }) => [
      name,
      decryptSecret(valueEncrypted),
    ])
  );

/**
 * The variables for one run, decrypted: the organization's global variables,
 * then the function's own, which take the place of a global one of the same
 * name. Never store the result.
 */
export const loadEnvForRun = async (fn: {
  id: string;
  organizationId: string;
}): Promise<Record<string, string>> => {
  const select = { name: true, valueEncrypted: true } as const;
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
  return { ...decrypted(globals), ...decrypted(own) };
};
