// src/app/authStore.tsx
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { logoutD019, renewD019, subscribeD019Session } from "./d019Session";
import "./api";

// D019: secure cookie/memory-only custody via d019Session.
export type AuthMode = "guest" | "member";

export type AuthState = {
  mode: AuthMode;
  user: any | null;
  accessToken: string | null;
  refreshToken: string | null; // kept in memory for convenience; source of truth is localStorage
};

export type RouteReason =
  | null
  | "password_required"
  | "profile_incomplete"
  | "details_saved";

type AuthContextValue = {
  // Auth state
  auth: AuthState;
  
  authReady: boolean;
  
  setAuth: React.Dispatch<React.SetStateAction<AuthState>>;
  
  // Why did we route you here?
  routeReason: RouteReason;
  setRouteReason: React.Dispatch<React.SetStateAction<RouteReason>>;

  // Used during onboarding/resume onboarding
  onboardingUsername: string;
  setOnboardingUsername: React.Dispatch<React.SetStateAction<string>>;

  // If user is a guest and tries to access a member-only page,
  // we route them to /login and remember where to return to after login.
  loginReturnTo: string;
  setLoginReturnTo: React.Dispatch<React.SetStateAction<string>>;

  // Derived identity key (PSN / staff identity)
  psn: string;

  // A memoized auth header for API requests
  authHeader: Record<string, string>;

  // Big reset button (logout + clear onboarding + clear routeReason)
  resetToGuestState(): void;

  // V4: refresh token persistence helpers (single source of truth)
  persistRefreshToken(refreshToken: string): void;
  clearPersistedRefreshToken(): void;
};

const AuthCtx = createContext<AuthContextValue | null>(null);

// NOTE: this key must match what you inspect in DevTools Application tab
const REFRESH_TOKEN_STORAGE_KEY = "xcmxfa:refreshToken";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // --------------------------------------------
  // 1) Auth state (AppRoot is boss)
  // --------------------------------------------
  const [auth, setAuth] = useState<AuthState>({
    mode: "guest",
    user: null,
    accessToken: null,
    refreshToken: null,
  });
  
  const [authReady, setAuthReady] = useState(false);

  // --------------------------------------------
  // 2) Global routing helper states
  // --------------------------------------------
  const [routeReason, setRouteReason] = useState<RouteReason>(null);
  const [onboardingUsername, setOnboardingUsername] = useState("");
  const [loginReturnTo, setLoginReturnTo] = useState("/home");

  // --------------------------------------------
  // 3) V4: refresh token persistence helpers
  // --------------------------------------------
  const clearPersistedRefreshToken = () => {try{localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);}catch{}};
  const persistRefreshToken = (_refreshToken:string) => clearPersistedRefreshToken();
  useEffect(()=>{
    let alive=true;
    const unsubscribe=subscribeD019Session(s=>{
      if(!alive)return;
      setAuth(s?{mode:"member",user:s.user,accessToken:s.accessToken,refreshToken:s.refreshToken}:{mode:"guest",user:null,accessToken:null,refreshToken:null});
    });
    clearPersistedRefreshToken();
    renewD019(true).finally(()=>{if(alive)setAuthReady(true);});
    return ()=>{alive=false;unsubscribe();};
  },[]);
  // --------------------------------------------
  // 5) Derived: psn (identity key)
  // --------------------------------------------
  const psn = useMemo(() => {
    return String(auth?.user?.staff_identity || auth?.user?.username || "")
      .trim()
      .toUpperCase();
  }, [auth?.user?.staff_identity, auth?.user?.username]);

  // --------------------------------------------
  // 6) Derived: authHeader for API calls
  // --------------------------------------------
  const authHeader: Record<string, string> = auth.accessToken
    ? { Authorization: `Bearer ${auth.accessToken}` }
    : {};

  // --------------------------------------------
  // 7) Reset to guest state (matches RN resetToGuestState)
  // --------------------------------------------
const resetToGuestState = () => {
  setAuth({ mode: "guest", user: null, accessToken: null, refreshToken: null });
  setAuthReady(true);
  setRouteReason(null);
  setOnboardingUsername("");
  setLoginReturnTo("/home");
  clearPersistedRefreshToken();

    // Idiot-guide:
    // If the user logs out, we must allow a future boot refresh attempt to run again.
    // This clears the dedupe so next page load can refresh with a newly stored token.
    void logoutD019().then(revoked=>{if(!revoked)console.warn("Server logout could not be confirmed");});
  };

  return (
<AuthCtx.Provider
  value={{
    auth,
    authReady,
    setAuth,
    routeReason,
    setRouteReason,
    onboardingUsername,
    setOnboardingUsername,
    loginReturnTo,
    setLoginReturnTo,
    psn,
    authHeader,
    resetToGuestState,
    persistRefreshToken,
    clearPersistedRefreshToken,
  }}
>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
