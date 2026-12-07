import { randomUUID } from "node:crypto";
import { z } from "zod";
import { safetySchema, targetSchema } from "../../_module/lib/contracts";
import { guard, readBody } from "../../_module/server/http/guard";
import { limitConnectionTests } from "../../_module/server/profiles/rate-limit";
import {
  apiOriginSchema,
  editSchema,
} from "../../_module/server/profiles/schema";
import {
  connectionFailure,
  databaseFromUrl,
  urlConnectionSchema,
} from "../../_module/server/profiles/url-connection";
import { profiles } from "../../_module/server/target/context";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  guard(request, ({ actor, config }) => {
    const params = new URL(request.url).searchParams;
    const repository = profiles(config);
    if (params.has("id")) {
      return Response.json(
        repository.editable(
          actor,
          targetSchema.parse({
            profileId: params.get("id"),
            revision: Number(params.get("revision")),
          })
        )
      );
    }
    return Response.json({ actor, profiles: repository.list(actor) });
  });
type Repository = ReturnType<typeof profiles>;
type Actor = Parameters<Repository["editable"]>[0];

/** The edit a URL form describes: a new connection, with an optional API. */
const editFromUrl = (
  data: Omit<z.infer<typeof urlConnectionSchema>, "name"> & { name: string }
) => ({
  accountIds: [],
  api: data.api
    ? {
        origin: data.api.origin,
        token: { mode: "replace" as const, value: data.api.token },
      }
    : null,
  database: databaseFromUrl(data.url),
  environment: data.environment,
  expectedRevision: 0,
  globalDiagnostics: true,
  id: `oms-${randomUUID()}`,
  name: data.name,
});

/**
 * An edit from the connection drawer: a blank URL keeps the saved database,
 * and a blank token keeps the saved token for the same API URL.
 */
const urlEditSchema = z
  .object({
    api: z
      .object({
        origin: apiOriginSchema,
        token: z.string().min(32).max(4096).optional(),
      })
      .strict()
      .nullable(),
    environment: safetySchema,
    name: z.string().trim().max(80),
    profileId: z.string().min(1).max(80),
    revision: z.number().int().nonnegative(),
    url: z.string().trim().max(4096).optional(),
  })
  .strict();

const editFromUrlEdit = (
  repository: Repository,
  actor: Actor,
  data: z.infer<typeof urlEditSchema>
) => {
  const current = repository.editable(actor, {
    profileId: data.profileId,
    revision: data.revision,
  });
  return {
    accountIds: current.accountIds,
    api: data.api
      ? {
          origin: data.api.origin,
          token: data.api.token
            ? { mode: "replace" as const, value: data.api.token }
            : { mode: "keep" as const },
        }
      : null,
    database: data.url
      ? databaseFromUrl(data.url)
      : { ...current.database, password: { mode: "keep" as const } },
    environment: data.environment,
    expectedRevision: data.revision,
    globalDiagnostics: current.globalDiagnostics,
    id: data.profileId,
    name: data.name || "Connection test",
  };
};

/** Runs a save, turning an unreachable database or API into a clear error. */
const saved = async (work: () => Promise<unknown>) => {
  try {
    return Response.json({ profile: await work() });
  } catch (error) {
    return connectionFailure(error);
  }
};

type Handler = (
  repository: Repository,
  actor: Actor,
  data: unknown
) => Promise<Response>;

const ACTIONS = {
  disable: (repository, actor, data) => {
    repository.disable(actor, targetSchema.parse(data));
    return Promise.resolve(Response.json({ ok: true }));
  },
  reset: async (repository, actor, data) =>
    Response.json({
      profile: await repository.reset(actor, targetSchema.parse(data)),
    }),
  save: async (repository, actor, data) =>
    Response.json({
      profile: await repository.save(actor, editSchema.parse(data)),
    }),
  "save-edit": (repository, actor, data) => {
    const edit = urlEditSchema
      .extend({ name: z.string().trim().min(1).max(80) })
      .parse(data);
    return saved(() =>
      repository.save(actor, editFromUrlEdit(repository, actor, edit))
    );
  },
  "save-url": (repository, actor, data) => {
    const edit = urlConnectionSchema.parse(data);
    return saved(() => repository.save(actor, editFromUrl(edit)));
  },
  "test-edit": async (repository, actor, data) =>
    Response.json(
      await repository.test(
        actor,
        editFromUrlEdit(repository, actor, urlEditSchema.parse(data))
      )
    ),
  // Checks a URL form before saving it; the name is not needed yet.
  "test-url": async (repository, actor, data) => {
    const edit = urlConnectionSchema
      .extend({ name: z.string().trim().max(80).optional() })
      .parse(data);
    return Response.json(
      await repository.test(
        actor,
        editFromUrl({ ...edit, name: edit.name || "Connection test" })
      )
    );
  },
} satisfies Record<string, Handler>;

export const POST = (request: Request) =>
  guard(request, async ({ actor, config }) => {
    const input = z
      .object({
        action: z.enum(Object.keys(ACTIONS) as [keyof typeof ACTIONS]),
        data: z.unknown(),
      })
      .parse(await readBody(request));
    // Checks while filling in the drawer get their own allowance, so they
    // never use up the attempts a save needs.
    limitConnectionTests(
      input.action.startsWith("test-") ? `${actor.id}:test` : actor.id
    );
    return ACTIONS[input.action](profiles(config), actor, input.data);
  });
