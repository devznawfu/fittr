import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { authApi, userApi, setStoredAccessToken, getStoredAccessToken } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await userApi.getMe();
      setUser(data.user);
      return data.user;
    } catch (err) {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Try to load user session on app start
    const token = getStoredAccessToken();
    if (token) {
      refreshUser();
    } else {
      // Also try refresh cookie
      refreshUser();
    }
  }, [refreshUser]);

  const login = async (email, password) => {
    const data = await authApi.login(email, password);
    setStoredAccessToken(data.access_token);
    setUser(data.user);
    return data;
  };

  const register = async (email, password, name) => {
    const data = await authApi.register(email, password, name);
    setStoredAccessToken(data.access_token);
    setUser(data.user);
    return data;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch (e) {
      // proceed with local cleanup
    }
    setStoredAccessToken(null);
    setUser(null);
  };

  const updateUser = (updatedUser) => {
    setUser((prev) => ({ ...prev, ...updatedUser }));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        updateUser,
        refreshUser,
        isAuthenticated: Boolean(user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

