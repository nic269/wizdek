import {
  acceptInvitation,
  declineInvitation,
  InvitationError,
  listInvitationsForEmail,
  previewInvitation,
} from "@repo/auth/invitations";
import { getCurrentSession } from "@repo/auth/session";
import { sendInvitationDeclinedMail } from "@repo/mail";
import { ApiError } from "../errors";
import { requireOrganizationInvitationsEnabled } from "../feature-guards";
import { os } from "./implementer";
import { invitationErrorStatus as errorStatus } from "./organization-management";

const toApiError = (error: unknown) =>
  error instanceof InvitationError
    ? new ApiError(
        error.code,
        error.message,
        errorStatus[error.code],
        undefined,
        {
          cause: error,
        }
      )
    : error;

const requireSession = async (headers: Headers) => {
  const session = await getCurrentSession(headers);
  if (!session) {
    throw new ApiError("UNAUTHORIZED", "Authentication required.", 401);
  }
  return session;
};

export const invitationsRouter = {
  accept: os.invitations.accept.handler(async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const session = await requireSession(context.headers);

    try {
      const organization = await acceptInvitation({
        token: input.token,
        sessionId: session.session.id,
        userEmail: session.user.email,
        userId: session.user.id,
      });
      return { data: { organization } };
    } catch (error) {
      throw toApiError(error);
    }
  }),
  // Whoever holds the link may turn it down, as they may read it.
  decline: os.invitations.decline.handler(async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const declined = await declineInvitation({ token: input.token }).catch(
      (error: unknown) => {
        throw toApiError(error);
      }
    );
    if (declined.inviter) {
      try {
        await sendInvitationDeclinedMail({
          email: declined.email,
          organizationName: declined.organizationName,
          to: declined.inviter.email,
        });
      } catch (error) {
        context.logger.error("invitation.declined_mail_failed", {
          message:
            error instanceof Error ? error.message : "Unknown mail error",
        });
      }
    }
    return { data: { declined: true as const } };
  }),
  // Only a verified email may join without the link, since the link is what
  // proves the inbox otherwise.
  join: os.invitations.join.handler(async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const session = await requireSession(context.headers);
    if (!session.user.emailVerified) {
      throw new ApiError(
        "FORBIDDEN",
        "Verify your email before joining an organization.",
        403
      );
    }
    try {
      const organization = await acceptInvitation({
        invitationId: input.invitationId,
        sessionId: session.session.id,
        userEmail: session.user.email,
        userId: session.user.id,
      });
      return { data: { organization } };
    } catch (error) {
      throw toApiError(error);
    }
  }),
  mine: os.invitations.mine.handler(async ({ context }) => {
    requireOrganizationInvitationsEnabled();
    const session = await requireSession(context.headers);
    if (!session.user.emailVerified) {
      return { data: [] };
    }
    return {
      data: await listInvitationsForEmail({ email: session.user.email }),
    };
  }),
  // The token is the secret the invite link carries, so its holder may read
  // what they were invited to before signing in.
  preview: os.invitations.preview.handler(async ({ input }) => {
    requireOrganizationInvitationsEnabled();
    try {
      return { data: await previewInvitation({ token: input.token }) };
    } catch (error) {
      throw toApiError(error);
    }
  }),
};
