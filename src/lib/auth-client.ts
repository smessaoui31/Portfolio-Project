import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { auth } from "@/lib/auth";

export const authClient = createAuthClient({
  // No automatic redirect: the sign-in form shows the code step itself.
  plugins: [inferAdditionalFields<typeof auth>(), twoFactorClient()],
});
