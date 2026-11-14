import React from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useAuth } from "../hooks/useAuth";

export default function Layout({ children, currentTab }) {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const navLinks = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/wardrobe", label: "Wardrobe" },
    { href: "/roulette", label: "Roulette" },
    { href: "/capsule", label: "Capsule" },
    { href: "/analytics", label: "Analytics" },
    { href: "/favorites", label: "Favorites" },
    { href: "/history", label: "History" },
  ];

  const isActive = (href) => {
    if (href === "/dashboard" && router.pathname === "/dashboard") return true;
    if (href !== "/dashboard" && router.pathname.startsWith(href)) return true;
    return false;
  };

  return (
    <div className="min-h-screen bg-[#F9F6F0] text-[#3B322C] flex flex-col antialiased selection:bg-[#E27D60]/20 selection:text-[#3B322C]">
      {/* Calm, typography-led header with hairline border */}
      <header className="sticky top-0 z-30 bg-[#F9F6F0]/95 backdrop-blur-sm border-b border-[#3B322C]/10 px-6 py-4 transition-colors">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          {/* Brand */}
          <Link href={isAuthenticated ? "/dashboard" : "/"} className="flex items-center space-x-2 group">
            <span className="font-semibold text-xl tracking-tight text-[#3B322C] group-hover:text-[#E27D60] transition-colors">
              fittr
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#E27D60]"></span>
          </Link>

          {/* Navigation Links */}
          {isAuthenticated && (
            <nav className="hidden md:flex items-center space-x-7 text-sm font-medium">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`transition-colors py-1 ${
                    isActive(link.href)
                      ? "text-[#E27D60] font-semibold border-b-2 border-[#E27D60]"
                      : "text-[#3B322C]/70 hover:text-[#3B322C]"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          )}

          {/* Right Action Profile / Auth: Clean unified header layout */}
          <div className="flex items-center space-x-3 text-sm">
            {isAuthenticated ? (
              <div className="flex items-center space-x-3">
                <Link
                  href="/wardrobe/upload"
                  className="px-3.5 py-1.5 text-xs font-medium text-[#F9F6F0] bg-[#E27D60] rounded-lg hover:bg-[#E27D60]/90 transition-colors"
                >
                  + Add Item
                </Link>
                <Link
                  href="/account"
                  className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors flex items-center space-x-1.5 ${
                    router.pathname.startsWith("/account")
                      ? "border-[#E27D60] text-[#E27D60] bg-[#E27D60]/10 font-semibold"
                      : "border-[#3B322C]/15 text-[#3B322C]/80 hover:text-[#3B322C] hover:border-[#3B322C]/30 bg-[#F9F6F0]"
                  }`}
                  title="Account & Settings"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#85A389]"></span>
                  <span>{user?.name || "Account"}</span>
                </Link>
              </div>
            ) : (
              <div className="flex items-center space-x-3">
                <Link
                  href="/login"
                  className="text-xs font-medium text-[#3B322C]/80 hover:text-[#3B322C] transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/login?tab=register"
                  className="px-3 py-1.5 text-xs font-medium text-[#F9F6F0] bg-[#E27D60] rounded-lg hover:bg-[#E27D60]/90 transition-colors"
                >
                  Get Started
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Navigation bar */}
        {isAuthenticated && (
          <div className="flex md:hidden items-center justify-around pt-3 border-t border-[#3B322C]/10 mt-3 text-xs">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`${
                  isActive(link.href) ? "text-[#E27D60] font-semibold" : "text-[#3B322C]/70"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8">
        {children}
      </main>

      {/* Minimal Hairline Footer */}
      <footer className="border-t border-[#3B322C]/10 py-6 text-center text-xs text-[#3B322C]/50">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between px-6 gap-2">
          <span>fittr — digital wardrobe & outfit intelligence</span>
          <div className="flex items-center space-x-4">
            <Link href="/wardrobe" className="hover:text-[#3B322C] transition-colors">Closet</Link>
            <Link href="/roulette" className="hover:text-[#3B322C] transition-colors">Mix</Link>
            <Link href="/account?tab=settings" className="hover:text-[#3B322C] transition-colors">Settings</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
