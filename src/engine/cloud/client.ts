import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const origin = import.meta.env.VITE_SUPABASE_REDIRECT_ORIGIN as string | undefined;
const enabled = import.meta.env.VITE_SUPABASE_AUTH_ENABLED !== "false"
  && (!origin || origin === location.origin);

export const cloudClient = enabled && url && key
  ? createClient(url, key, {
      auth: { flowType: "pkce", storageKey: "chudgames.supabase.auth" },
    })
  : null;
