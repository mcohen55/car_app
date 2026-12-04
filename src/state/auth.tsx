import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { clearLocalData, startSync, stopSync, syncStatus } from '../lib/sync';

interface AuthApi {
  session: Session | null | undefined; // undefined while loading
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (userId) void startSync(userId);
  }, [userId]);

  const signOut = async () => {
    stopSync();
    await supabase.auth.signOut();
    await clearLocalData();
    try {
      localStorage.removeItem('activeVehicleId');
    } catch {
      /* ignore */
    }
  };

  return <Ctx.Provider value={{ session, signOut }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside provider');
  return v;
}

export const useSyncStatus = () => useSyncExternalStore(syncStatus.subscribe, syncStatus.get);
