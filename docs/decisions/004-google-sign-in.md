# 4. Google sign-in, then an authenticator code

31 December 2026. Accepted by the owner.

There is no sending domain, and [Supabase's own email service](https://supabase.com/docs/guides/auth/auth-smtp) only reaches members of the project's team. Password sign-up would leave everyone else unable to confirm their address. Switching confirmation off would let anyone sign up as someone else.

Google confirms the address and leaves no passwords to protect. Everyone still needs a code from an authenticator app.

**Trade-off:** people need a Google account. Email sign-in can be added once there is a domain.
