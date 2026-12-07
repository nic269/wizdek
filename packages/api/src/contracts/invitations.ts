import { z } from "zod";
import { apiContract, dataEnvelope } from "./base";
import { invitationStatusSchema } from "./organizations";

const invitationTokenInput = z.object({ token: z.string().min(32).max(256) });

const joinedOrganization = z.object({
  organization: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
  }),
});

export const invitationsContract = {
  accept: apiContract
    .route({
      method: "POST",
      operationId: "invitations.accept",
      path: "/api/invitations/accept",
      summary: "Accept an organization invitation",
    })
    .input(invitationTokenInput)
    .output(dataEnvelope(joinedOrganization)),
  decline: apiContract
    .route({
      method: "POST",
      operationId: "invitations.decline",
      path: "/api/invitations/decline",
      summary: "Decline an organization invitation",
    })
    .input(invitationTokenInput)
    .output(dataEnvelope(z.object({ declined: z.literal(true) }))),
  join: apiContract
    .route({
      method: "POST",
      operationId: "invitations.join",
      path: "/api/invitations/{invitationId}/join",
      summary: "Accept an invitation sent to the signed-in person's email",
    })
    .input(z.object({ invitationId: z.string().min(1).max(64) }))
    .output(dataEnvelope(joinedOrganization)),
  mine: apiContract
    .route({
      method: "GET",
      operationId: "invitations.mine",
      path: "/api/invitations/mine",
      summary: "List open invitations sent to the signed-in person's email",
    })
    .output(
      dataEnvelope(
        z.array(
          z.object({
            expiresAt: z.date(),
            id: z.string(),
            invitedBy: z.object({ name: z.string() }).nullable(),
            organization: z.object({ id: z.string(), name: z.string() }),
            role: z.object({ name: z.string() }).nullable(),
          })
        )
      )
    ),
  preview: apiContract
    .route({
      method: "POST",
      operationId: "invitations.preview",
      path: "/api/invitations/preview",
      summary: "Describe an organization invitation before accepting it",
    })
    .input(invitationTokenInput)
    .output(
      dataEnvelope(
        z.object({
          acceptedAt: z.date().nullable(),
          connectedStoreCount: z.number().int().nonnegative(),
          email: z.email(),
          expiresAt: z.date(),
          invitedBy: z.object({ name: z.string() }).nullable(),
          organization: z.object({ id: z.string(), name: z.string() }),
          role: z.object({ name: z.string() }).nullable(),
          status: invitationStatusSchema,
        })
      )
    ),
};
