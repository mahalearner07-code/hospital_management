import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "../lib/api";
import type { Role, User } from "../types";

interface AuthApi {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  isAdmin: boolean;
  can: (permission: "manage_clinic" | "manage_staff" | "delete_records") => boolean;
}

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get<User>("/api/auth/me");
      setUser(me);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener("medidesk:unauthorized", handler);
    return () => window.removeEventListener("medidesk:unauthorized", handler);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const result = await api.post<{ user: User }>("/api/auth/login", { username, password });
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } catch {
      /* session may already be gone */
    }
    setUser(null);
  }, []);

  const value = useMemo<AuthApi>(() => {
    const role: Role | undefined = user?.role;
    return {
      user,
      loading,
      login,
      logout,
      refresh,
      isAdmin: role === "admin",
      can: (permission) => {
        if (role === "admin") return true;
        return false;
      },
    };
  }, [user, loading, login, logout, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
