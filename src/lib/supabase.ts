import { createClient } from '@supabase/supabase-js';

// Public values: the publishable key only allows what the database's row-level security permits
// (each signed-in person can read and write their own rows, nothing else).
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://temgmbpeyhbsvysoncuk.supabase.co';
const key = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_DwH92ZWY_-NDYpf1DOEdEg_w5RZIp0l';

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
