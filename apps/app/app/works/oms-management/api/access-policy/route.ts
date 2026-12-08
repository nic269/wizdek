import { z } from "zod";
import { policyState, policyVersion } from "../../_module/lib/access-policy";
import { targetSchema } from "../../_module/lib/contracts";
import { invariant } from "../../_module/server/errors";
import { guard, readBody } from "../../_module/server/http/guard";
import {
  bridgeRequest,
  databaseFingerprint,
  verifyBinding,
} from "../../_module/server/oms-api/client";
import { writesAllowed } from "../../_module/server/settings";
import { profiles, readTarget } from "../../_module/server/target/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const saveSchema = targetSchema.extend({
  ips: z.string().max(32_768),
  exceptions: z.string().max(32_768),
  version: policyVersion,
});

function handle(request: Request) {
  return guard(request, async ({ actor, config }) => {
    const save =
      request.method === "POST"
        ? saveSchema.parse(await readBody(request, 512 * 1024))
        : null;
    const params = new URL(request.url).searchParams;
    const target = targetSchema.parse(
      save ?? {
        profileId: params.get("profileId"),
        revision: Number(params.get("revision")),
      }
    );
    const data = await readTarget(
      actor,
      target,
      config,
      "health",
      async (_db, connection, compatibility) => {
        invariant(
          connection.globalDiagnostics,
          "global_scope_required",
          "Access policy requires database-wide access.",
          403
        );
        const identity = await verifyBinding(
          connection,
          config,
          compatibility.databaseIdentity
        );
        invariant(
          Array.isArray(identity.actions) &&
            identity.actions.includes("access-policy.manage"),
          "feature_unavailable",
          "This OMS deployment does not support access policy management yet.",
          409
        );
        const body = {
          action: "access-policy.manage",
          ...(save && {
            ips: save.ips,
            exceptions: save.exceptions,
            version: save.version,
          }),
        };
        if (save) {
          const repository = profiles(config);
          repository.resolve(actor, target, "settings:write");
          invariant(
            writesAllowed(
              config,
              target.profileId,
              databaseFingerprint(connection)
            ),
            "writes_disabled",
            "Enable Allow writes for this connection.",
            403
          );
          repository.store.audit(
            actor.id,
            target.profileId,
            target.revision,
            "access-policy.save.requested",
            { version: save.version }
          );
        }
        const state = policyState.parse(
          await bridgeRequest(
            connection,
            config,
            save ? "commands" : "preview",
            body
          )
        );
        if (save) {
          invariant(
            state.applied,
            "policy_unconfirmed",
            "Reload the policy to check whether the save was applied.",
            502
          );
          profiles(config).store.audit(
            actor.id,
            target.profileId,
            target.revision,
            "access-policy.applied",
            { version: state.version }
          );
        }
        return state;
      }
    );
    return Response.json(data);
  });
}
export const GET = handle;
export const POST = handle;
