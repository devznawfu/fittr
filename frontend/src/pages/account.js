import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../components/Layout";
import { useAuth } from "../hooks/useAuth";
import { userApi } from "../lib/api";

export default function UnifiedAccountPage() {
  const router = useRouter();
  const { user, updateUser, logout } = useAuth();

  // Tab State: "account" or "settings"
  const [activeTab, setActiveTab] = useState("account");

  // Sync tab with URL query parameter (?tab=settings or ?tab=account)
  useEffect(() => {
    if (router.isReady) {
      if (router.query.tab === "settings") {
        setActiveTab("settings");
      } else {
        setActiveTab("account");
      }
    }
  }, [router.isReady, router.query.tab]);

  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    router.replace(
      {
        pathname: "/account",
        query: tabKey === "settings" ? { tab: "settings" } : {},
      },
      undefined,
      { shallow: true }
    );
  };

  // Account editing states
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [savingName, setSavingName] = useState(false);
  const [accountMsg, setAccountMsg] = useState("");

  // Update local name state when user object loads
  useEffect(() => {
    if (user?.name) {
      setName(user.name);
    }
  }, [user]);

  const handleUpdateName = async (e) => {
    e.preventDefault();
    setSavingName(true);
    try {
      const data = await userApi.updateMe({ name });
      updateUser(data.user);
      setEditingName(false);
      setAccountMsg("Display name updated successfully.");
      setTimeout(() => setAccountMsg(""), 3000);
    } catch (err) {
      alert("Failed to update profile: " + err.message);
    } finally {
      setSavingName(false);
    }
  };

  // Settings states
  const [units, setUnits] = useState("metric");
  const [autoLocation, setAutoLocation] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState("");

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const handleDeleteAccount = async () => {
    const confirmation = prompt(
      "Type 'DELETE' to confirm permanent deletion of your account, digital wardrobe, and outfit records:"
    );
    if (confirmation !== "DELETE") return;

    setDeleting(true);
    try {
      await userApi.deleteAccount();
      alert("Your account and all associated wardrobe data have been permanently removed.");
      router.push("/");
    } catch (err) {
      alert("Failed to delete account: " + err.message);
      setDeleting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-5xl mx-auto py-6">
        {/* Page Top Heading */}
        <div className="border-b border-[#3B322C]/10 pb-6 mb-8">
          <span className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
            Preferences & Identity
          </span>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3B322C] mt-1">
            Account & Settings
          </h1>
          <p className="text-xs text-[#3B322C]/60 mt-1">
            Manage your personal profile, silhouette sizing calibration, and system configurations in one place.
          </p>
        </div>

        {/* 2-Column Split: Left Sidebar & Right Dynamic Content */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Left-Hand Sidebar (Columns 1-4) */}
          <aside className="md:col-span-4 bg-[#F2ECE0]/60 rounded-2xl border border-[#3B322C]/10 p-3 space-y-1">
            <div className="px-3 py-2 text-[11px] font-semibold text-[#3B322C]/40 uppercase tracking-wider">
              Navigation
            </div>

            {/* Row 1: Account */}
            <button
              type="button"
              onClick={() => handleTabChange("account")}
              className={`w-full text-left px-4 py-3 rounded-xl text-xs font-medium transition-all flex items-center justify-between ${
                activeTab === "account"
                  ? "bg-[#F9F6F0] text-[#E27D60] font-semibold border border-[#E27D60]/20 shadow-none"
                  : "text-[#3B322C]/70 hover:text-[#3B322C] hover:bg-[#F2ECE0]"
              }`}
            >
              <div className="flex items-center space-x-3">
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeTab === "account" ? "bg-[#E27D60]" : "bg-[#3B322C]/25"
                  }`}
                />
                <span>Account</span>
              </div>
              <span className="text-[10px] text-[#3B322C]/40">Profile & Access</span>
            </button>

            {/* Row 2: Settings */}
            <button
              type="button"
              onClick={() => handleTabChange("settings")}
              className={`w-full text-left px-4 py-3 rounded-xl text-xs font-medium transition-all flex items-center justify-between ${
                activeTab === "settings"
                  ? "bg-[#F9F6F0] text-[#E27D60] font-semibold border border-[#E27D60]/20 shadow-none"
                  : "text-[#3B322C]/70 hover:text-[#3B322C] hover:bg-[#F2ECE0]"
              }`}
            >
              <div className="flex items-center space-x-3">
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeTab === "settings" ? "bg-[#E27D60]" : "bg-[#3B322C]/25"
                  }`}
                />
                <span>Settings</span>
              </div>
              <span className="text-[10px] text-[#3B322C]/40">System Preferences</span>
            </button>

            {/* Quick Session Indicator at bottom of sidebar */}
            <div className="pt-4 mt-4 border-t border-[#3B322C]/10 px-3 pb-2 text-[11px] text-[#3B322C]/50 flex items-center justify-between">
              <span className="truncate max-w-[150px]">{user?.email}</span>
              <button
                onClick={handleLogout}
                className="text-[#E27D60] hover:underline text-[11px] font-medium"
              >
                Sign Out
              </button>
            </div>
          </aside>

          {/* Right-Side Dynamic Content (Columns 5-12) */}
          <section className="md:col-span-8 bg-[#F9F6F0]">
            {/* DYNAMIC VIEW 1: ACCOUNT CONTENT */}
            {activeTab === "account" && (
              <div className="space-y-6">
                {accountMsg && (
                  <div className="p-3 rounded-xl bg-[#85A389]/15 border border-[#85A389]/30 text-xs text-[#85A389] text-center font-medium">
                    {accountMsg}
                  </div>
                )}

                {/* Profile Overview Card */}
                <div className="bg-[#F2ECE0]/60 p-6 rounded-2xl border border-[#3B322C]/10 space-y-4">
                  <div className="flex items-center space-x-4">
                    <div className="w-14 h-14 rounded-full bg-[#EAE0D0] flex items-center justify-center text-lg font-semibold text-[#3B322C]">
                      {user?.name ? user.name.charAt(0).toUpperCase() : "U"}
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-[#3B322C]">
                        {user?.name || "Student"}
                      </h2>
                      <p className="text-xs text-[#3B322C]/60">{user?.email}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#85A389]/15 text-[#85A389] text-[10px] font-medium capitalize">
                          {user?.style_preference || "Minimalist"} Style
                        </span>
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#3B322C]/10 text-[#3B322C] text-[10px] font-medium capitalize">
                          {user?.body_type || "Proportional"} Silhouette
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Stacked Text-Link Rows Separated by Hairline Dividers */}
                <div className="border-t border-[#3B322C]/10 divide-y divide-[#3B322C]/10 text-xs">
                  {/* Edit Display Name */}
                  <div className="py-4">
                    {editingName ? (
                      <form onSubmit={handleUpdateName} className="flex items-center space-x-2">
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="px-3 py-1.5 rounded-lg bg-[#F2ECE0]/70 border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
                        />
                        <button
                          type="submit"
                          disabled={savingName}
                          className="px-3.5 py-1.5 rounded-lg bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingName(false)}
                          className="text-xs text-[#3B322C]/50 hover:text-[#3B322C] px-2"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-[#3B322C]">Display Name</span>
                          <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                            {user?.name || "None specified"}
                          </p>
                        </div>
                        <button
                          onClick={() => setEditingName(true)}
                          className="text-[#E27D60] font-medium hover:underline"
                        >
                          Edit
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Sizing Profile */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Sizing Profile</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        Tops: {user?.sizes?.tops || "M"} • Bottoms: {user?.sizes?.bottoms || "32"} • Shoes: {user?.sizes?.shoes || "10"}
                      </p>
                    </div>
                    <Link href="/onboarding" className="text-[#85A389] font-medium hover:underline">
                      Re-run Intake &rarr;
                    </Link>
                  </div>

                  {/* Body Silhouette */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Body Silhouette Calibration</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5 capitalize">
                        {user?.body_type || "Rectangle"} shape
                      </p>
                    </div>
                    <Link href="/onboarding" className="text-[#85A389] font-medium hover:underline">
                      Adjust &rarr;
                    </Link>
                  </div>

                  {/* Connected Accounts */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Connected Identity</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        {user?.google_connected
                          ? `Signed in with Google${user?.email ? ` as ${user.email}` : ""}`
                          : "Google account not linked. Sign out and sign in with Google."}
                      </p>
                    </div>
                    <span className="text-[10px] text-[#85A389] font-medium bg-[#85A389]/15 px-2 py-0.5 rounded-full">
                      Secured
                    </span>
                  </div>

                  {/* Sign Out */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Session</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        End your authenticated session on this browser
                      </p>
                    </div>
                    <button
                      onClick={handleLogout}
                      className="text-xs text-[#3B322C]/70 hover:text-[#3B322C] font-medium px-3.5 py-1.5 rounded-lg border border-[#3B322C]/15 hover:border-[#3B322C]/30 bg-[#F9F6F0] transition-colors"
                    >
                      Sign Out
                    </button>
                  </div>

                  {/* Delete Account */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#E27D60]">Permanently Delete Account</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        Purges all uploaded garments, OpenFashionCLIP embeddings, and saved outfits.
                      </p>
                    </div>
                    <button
                      disabled={deleting}
                      onClick={handleDeleteAccount}
                      className="text-xs text-[#E27D60] font-medium hover:underline"
                    >
                      {deleting ? "Deleting..." : "Delete Account"}
                    </button>
                  </div>

                  {/* Quick Shortcut to Settings */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">System Settings & Preferences</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        Switch units, adjust weather geolocation, and privacy controls
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTabChange("settings")}
                      className="text-[#E27D60] font-medium hover:underline"
                    >
                      View Settings &rarr;
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* DYNAMIC VIEW 2: SETTINGS CONTENT */}
            {activeTab === "settings" && (
              <div className="space-y-6">
                {settingsMsg && (
                  <div className="p-3 rounded-xl bg-[#85A389]/15 border border-[#85A389]/30 text-xs text-[#85A389] text-center font-medium">
                    {settingsMsg}
                  </div>
                )}

                <div className="border-t border-[#3B322C]/10 divide-y divide-[#3B322C]/10 text-xs">
                  {/* Temperature & Measurement Units */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Measurement Units</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        Affects weather display and clothing sizing scale
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setUnits("metric");
                          setSettingsMsg("Units updated to Metric (°C).");
                          setTimeout(() => setSettingsMsg(""), 2500);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${
                          units === "metric"
                            ? "bg-[#3B322C] text-[#F9F6F0]"
                            : "bg-[#F2ECE0] text-[#3B322C]/60 hover:text-[#3B322C]"
                        }`}
                      >
                        Metric (°C)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUnits("imperial");
                          setSettingsMsg("Units updated to Imperial (°F).");
                          setTimeout(() => setSettingsMsg(""), 2500);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${
                          units === "imperial"
                            ? "bg-[#3B322C] text-[#F9F6F0]"
                            : "bg-[#F2ECE0] text-[#3B322C]/60 hover:text-[#3B322C]"
                        }`}
                      >
                        Imperial (°F)
                      </button>
                    </div>
                  </div>

                  {/* Weather Geolocation Permission */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Weather Geolocation</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        {autoLocation
                          ? "Synchronizing via browser geolocation proxy"
                          : "Fixed default coordinates"}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        const next = !autoLocation;
                        setAutoLocation(next);
                        setSettingsMsg(next ? "Geolocation synchronization enabled." : "Geolocation disabled.");
                        setTimeout(() => setSettingsMsg(""), 2500);
                      }}
                      className="text-xs text-[#85A389] font-medium hover:underline"
                    >
                      {autoLocation ? "Disable" : "Enable"}
                    </button>
                  </div>

                  {/* Palette & Theme */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Visual Aesthetic</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        Calm warm cream base (#F9F6F0) with terracotta & sage accents
                      </p>
                    </div>
                    <span className="text-[11px] text-[#85A389] font-medium bg-[#85A389]/15 px-2.5 py-0.5 rounded-full">
                      Standard Active
                    </span>
                  </div>

                  {/* S3 Storage & Encryption */}
                  <div className="py-4 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#3B322C]">Image Privacy Architecture</span>
                      <p className="text-[11px] text-[#3B322C]/50 mt-0.5">
                        Temporary signed HMAC / S3 URLs with automatic expiration
                      </p>
                    </div>
                    <span className="text-[10px] text-[#85A389] font-medium">
                      Enforced
                    </span>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
