import { z } from "zod";
import { targetSchema } from "../../_module/lib/contracts";
import { guard, readBody } from "../../_module/server/http/guard";
import { databaseFingerprint } from "../../_module/server/oms-api/client";
import { pinnedAddress } from "../../_module/server/profiles/network-policy";
import {
  readSettings,
  updateSchema,
  updateSettings,
} from "../../_module/server/settings";
import { profiles } from "../../_module/server/target/context";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  guard(request, ({ actor, config }) => {
    const params = new URL(request.url).searchParams;
    const target = targetSchema.parse({
      profileId: params.get("profileId"),
      revision: Number(params.get("revision")),
    });
    const { connection } = profiles(config).resolve(
      actor,
      target,
      "settings:write"
    );
    return Response.json(
      readSettings(config, target.profileId, databaseFingerprint(connection))
    );
  });
export const POST = (request: Request) =>
  guard(request, async ({ actor, config }) => {
    const { target, version, update } = z
      .object({
        target: targetSchema,
        update: updateSchema,
        version: z.string().length(64),
      })
      .strict()
      .parse(await readBody(request));
    if (update.section === "storage" && update.storage?.endpoint) {
      await pinnedAddress(
        new URL(update.storage.endpoint).hostname.replace(/^\[|\]$/g, ""),
        false
      );
    }
    const repository = profiles(config);
    return repository.store.transaction(() => {
      const { connection } = repository.resolve(
        actor,
        target,
        "settings:write"
      );
      const fingerprint = databaseFingerprint(connection);
      updateSettings(config, target.profileId, fingerprint, version, update);
      repository.store.audit(
        actor.id,
        target.profileId,
        target.revision,
        "management.settings.update",
        {
          section: update.section,
          ...(update.section === "writes" ? { enabled: update.enabled } : {}),
        }
      );
      return Response.json(readSettings(config, target.profileId, fingerprint));
    });
  });
