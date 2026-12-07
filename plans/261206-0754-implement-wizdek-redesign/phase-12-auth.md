# Phase 12: Auth

## Context

- Board: Auth (one board, seven screens: Sign in, Sign up, Verify email, Forgot password, Reset password, Invite, Create organization).
- Code: `apps/app/app/(auth)/*`, `apps/app/app/invite/[token]/*`, `apps/app/app/shell/no-organization.tsx`, `packages/auth/src/{auth-options,invitations}.ts`, `packages/api/src/{contracts,routers}/invitations.ts`, `packages/mail`.

## Requirements

1. Layout: a 560px form column (logo with a "Wizdek" chip, the form centred at 380px, a footer) beside an inset panel with a dotted grid, an accent glow, a small flow illustration, status pills and the line "Every store, flow and database in one workspace." The panel hides on narrow screens.
2. Every form: 40px inputs and buttons, 24px titles, an inline red alert for errors, a show/hide password button, and buttons that read Signing in… / Signed in and the like.
3. Sign in: "Sign in to Wizdek", Forgot password? beside the label, "Create an account". On success a "Welcome back, [name]" screen with "Opening your dashboard…" and a link, while the app opens.
4. Sign up: Name, Work email, Password with a four-bar meter and three rules (10+ characters, a number, a symbol). An email already in use reads "An account already uses this email. Sign in instead, or reset the password."
5. Verify email: "Check your inbox", the address, "The link works for 24 hours", Resend email with a 30 s cooldown, "Use a different email", and the spam hint with the sender address. Opening the link keeps today's verifying, verified and expired states in the board's style.
6. Forgot password: email, Send reset link, then "Check your inbox … It works for 1 hour" and Back to sign in.
7. Reset password: "Choose a new password" for the account's email, New password with the meter, Confirm password, Update password; an expired or used link shows "This link has expired" with Send a new link before the form; done shows "Password updated" and Sign in.
8. Invite: "Join [org] on Wizdek", "[inviter] invited you to work on [org]'s stores, automation and data.", rows Organization, Your role, Invited email, Expires, a warning when signed in as someone else, "Accept and join [org]" and Decline; ended states for expired, revoked and accepted; signed-out visitors keep Create account / Sign in.
9. Create organization (people with no organization): "Set up your organization", the name with its hint, Create organization, then "or join one you were invited to" with each open invitation for the person's email and Join.

## Decisions (2026-12-07)

- The board wins on rules it states: passwords need 10 characters (the server minimum moves from 8 to 10) and a number or a symbol; verification links work for 24 hours instead of 1.
- Declining an invitation is real: the invitation becomes Declined, the inviter gets an email, and the audit log records it.
- The create-organization screen lists the person's open invitations and joins one without the email link, only for a verified email that matches.
- The reset form looks up the email behind the link, so it can name the account and show an expired link before the form.
- The no-organization screen leaves the shell and uses the auth layout, as on the board.
- The footer keeps "© 2026 Wizloft" only: there are no Privacy, Terms or Help pages to link to.
- The board's prototype hints ("open the link from the email") and sample names never ship; the side panel's illustration uses generic names and no counts.

## Result (2026-12-07)

- Done in the running app, dark and light: sign in (wrong password alert), sign up with the meter, Check your inbox, the verified link opening the setup screen, forgot password, reset password (the account's email, Password updated, then This link has expired on reload).
- Server: `DECLINED` invitation status with its migration, `declineInvitation`, `listInvitationsForEmail`, accept by id for the setup screen's Join, `findPasswordResetEmail`, the declined email to the inviter, and `/api/invitations/{decline,mine,{id}/join}`.
- Found and fixed on the way: the reset link sent people to the API host because the redirect was a relative path (better-auth resolves it against the API origin); auth forms now submit on Enter (the action button is never a submit button).
- The side panel's second node reads "Customer spend" so it fits the board's 210px node on one line.
- Tests: unit (app, api, auth, mail), auth integration (17), and the auth, invitations and organization-settings e2e specs on desktop and mobile (22), including Decline, Join from the setup screen and the reset page. The Shopify- and runner-dependent specs still need the dev server started with the fake Shopify and runner settings.

## Validation

- `pnpm check:ci`, `pnpm check-types`, unit and integration tests, the auth and invitation e2e specs.
- Check each screen in the running app in dark and light.
