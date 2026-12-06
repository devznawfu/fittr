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

  // Sign-in is Google-only: ask our API for Google's consent URL and go there.
  // Google redirects back to /auth/callback, which finishes the sign-in.
  const signInWithGoogle = async () => {
    const data = await authApi.getGoogleAuthUrl();
    if (!data.authorization_url) {
      throw new Error("Could not start Google sign-in.");
    }
    window.location.href = data.authorization_url;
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
        signInWithGoogle,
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

