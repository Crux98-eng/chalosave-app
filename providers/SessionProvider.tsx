import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, clearTokens, hasStoredSession, persistTokens } from '@/api';
import type { AuthenticatedSession, LoginRequest, RegisterRequest, User } from '@/api/chalosave-api';

type SessionContextValue = {
  user: User | null; ready: boolean; signIn: (body: LoginRequest) => Promise<void>; signUp: (body: RegisterRequest) => Promise<void>;
  signOut: () => Promise<void>; setUser: (user: User) => void;
};
const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {

  const [user, setUser] = useState<User | null>(null);
   const [ready, setReady] = useState(false);

  useEffect(() => { 
    let active = true;
     (async () => { try { if (api && await hasStoredSession()) { const result = await api.me(); 
      if (active) setUser(result.user);
     } 
    } catch {
       await clearTokens(); 
      } finally {
         if (active) setReady(true); }
         })(); return () => { active = false; }; }, []);

  const acceptSession = useCallback(async (session: AuthenticatedSession) => { await persistTokens(session.tokens); 
    setUser(session.user); }, []);

  const signIn = useCallback(async (body: LoginRequest) => { if (!api) throw new Error('API URL is not configured.'); await acceptSession(await api.login(body)); }, [acceptSession]);

  
  const signUp = useCallback(async (body: RegisterRequest) => { if (!api) throw new Error('API URL is not configured.'); await acceptSession(await api.register(body)); }, [acceptSession]);
  const signOut = useCallback(async () => { try { await api?.logout(); } finally { await clearTokens(); setUser(null); } }, []);
  const value = useMemo(() => ({ user, ready, signIn, signUp, signOut, setUser }), [user, ready, signIn, signUp, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
export function useSession() { const value = useContext(SessionContext); if (!value) throw new Error('useSession must be used inside SessionProvider'); return value; }
