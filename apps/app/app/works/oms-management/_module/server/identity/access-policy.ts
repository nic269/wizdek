import {
  type Actor,
  type Capability,
  capabilitySchema,
} from "../../lib/contracts";
import { invariant } from "../errors";
import { getOwner } from "../personal-config";
import type { ControlStore } from "../storage/control-store";

export function capabilitiesFor(
  actor: Actor,
  store: ControlStore
): Capability[] {
  return getOwner(store) === actor.id ? [...capabilitySchema.options] : [];
}

export function requireCapability(
  actor: Actor,
  capability: Capability,
  store: ControlStore
) {
  invariant(
    capabilitiesFor(actor, store).includes(capability),
    "forbidden",
    "Only the configured OMS Management owner can perform this action.",
    403
  );
}
