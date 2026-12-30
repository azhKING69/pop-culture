"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, Plus, Search, Settings, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { CommandPalette } from "@/components/CommandPalette";
import { AddMediaModal } from "@/components/AddMediaModal";

const LEFT_NAV = [
  { href: "/", label: "Home" },
  { href: "/discover", label: "Archive" },
  { href: "/lists", label: "Franchises" },
  { href: "/diary", label: "Diary" },
];

const RIGHT_NAV = [
  { href: "/editors", label: "Editor's" },
  { href: "/my-lists", label: "My Lists" },
  { href: "/watchlist", label: "Watchlist" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { commandOpen, addModalOpen, setCommandOpen, setAddModalOpen, toasts } = useArchive();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isHome = pathname === "/";

  // Global Esc shortcut -> navigate back (unless a modal, dropdown, or input is active)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (commandOpen || addModalOpen || mobileOpen) {
        if (mobileOpen) setMobileOpen(false);
        return;
      }
      // Don't navigate away if a custom RetroSelect listbox is open
      if (document.querySelector('[role="listbox"]')) return;
      // Don't yank away while editing a form field
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        active.blur();
        return;
      }
      if (pathname !== "/") {
        if (window.history.length > 1) {
          router.back();
        } else {
          router.push("/");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, addModalOpen, mobileOpen, pathname, router]);

  const renderBrandWordmark = (sizeClass: string) => (
    <span
      className={`font-brand inline-block font-black leading-none tracking-[0.02em] ${sizeClass}`}
    >
      <span className="text-[#bf574f]">pop-</span>
      <span className="text-[#3f7d7e]">culture</span>
    </span>
  );

  return (
    <div className="relative z-10 flex min-h-screen flex-col bg-[#eae1c9] text-[#342821]">
      {/* Cream Retro Header with Split Nav & Huge Centered Wordmark (No Logo) */}
      <header className="sticky top-0 z-40 bg-[#eae1c9]">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 border-b border-dashed border-[#5c4b3f]/45 py-4 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-4 lg:py-5">
            {/* Left Nav */}
            <nav className="hidden items-center gap-5 lg:flex">
              {LEFT_NAV.map(({ href, label }) => {
                const active =
                  href === "/" ? pathname === "/" : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`whitespace-nowrap font-display text-[15px] font-bold tracking-[0.01em] transition-colors ${
                      active
                        ? "text-[#3f7d7e] underline decoration-2 underline-offset-[6px]"
                        : "text-[#342821] hover:text-[#bf574f]"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>

            {/* Centered Bold Wide Large Wordmark — NO LOGO */}
            <Link
              href="/"
              className="group justify-self-start leading-none lg:justify-self-center"
              aria-label="pop-culture home"
            >
              {renderBrandWordmark("text-[20px] sm:text-[26px] lg:text-[32px]")}
            </Link>

            {/* Right Nav + Compact Actions */}
            <div className="flex items-center justify-end gap-4">
              <nav className="hidden items-center gap-5 lg:flex">
                {RIGHT_NAV.map(({ href, label }) => {
                  const active = pathname.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={`whitespace-nowrap font-display text-[15px] font-bold tracking-[0.01em] transition-colors ${
                        active
                          ? "text-[#3f7d7e] underline decoration-2 underline-offset-8"
                          : "text-[#342821] hover:text-[#bf574f]"
                      }`}
                    >
                      {label}
                    </Link>
                  );
                })}
              </nav>

              <div className="flex items-center gap-1.5 border-l border-dashed border-[#5c4b3f]/35 pl-3">
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className="flex h-8 w-8 items-center justify-center rounded-sm text-[#342821] transition-colors hover:bg-[#ded2b4] hover:text-[#bf574f]"
                  aria-label="Search archive"
                  title="Search (⌘K)"
                >
                  <Search className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="flex h-8 items-center gap-1 bg-[#bf574f] px-2.5 text-xs font-bold text-[#f6f0df] transition-colors hover:bg-[#9c423b]"
                  aria-label="Add title"
                  title="Add movie or series"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                  <span className="hidden sm:inline">Add</span>
                </button>
                <Link
                  href="/settings"
                  className={`hidden h-8 w-8 items-center justify-center rounded-sm transition-colors sm:flex ${
                    pathname.startsWith("/settings")
                      ? "bg-[#3f7d7e] text-[#f6f0df]"
                      : "text-[#342821] hover:bg-[#ded2b4] hover:text-[#bf574f]"
                  }`}
                  aria-label="Settings"
                  title="Settings & Import"
                >
                  <Settings className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen((p) => !p)}
                  className="flex h-8 w-8 items-center justify-center text-[#342821] lg:hidden"
                  aria-label="Toggle menu"
                >
                  {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileOpen && (
          <div className="border-b border-dashed border-[#5c4b3f]/45 bg-[#eae1c9] px-4 py-3 lg:hidden">
            <nav className="grid grid-cols-2 gap-1.5">
              {[...LEFT_NAV, ...RIGHT_NAV, { href: "/settings", label: "Settings" }].map(
                ({ href, label }) => {
                  const active =
                    href === "/" ? pathname === "/" : pathname.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileOpen(false)}
                      className={`px-3 py-2 font-display text-sm font-bold ${
                        active
                          ? "bg-[#bf574f] text-[#f6f0df]"
                          : "text-[#342821] hover:bg-[#ded2b4]"
                      }`}
                    >
                      {label}
                    </Link>
                  );
                }
              )}
            </nav>
          </div>
        )}
      </header>

      {/* Main content: homepage uses full-bleed color bands, inner pages sit on warm cream paper */}
      <main className="flex-1">
        {isHome ? (
          children
        ) : (
          <div className="mx-auto max-w-[1220px] px-4 py-8 sm:px-6 lg:px-8">
            {children}
          </div>
        )}
      </main>

      {/* Thin Red Footer Strip */}
      <footer className="w-full shrink-0 bg-[#bf574f] py-2 text-center">
        <a
          href="https://www.instagram.com/zizzyesque/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-ticket text-[11px] font-semibold tracking-[0.08em] text-[#f6f0df] transition-opacity hover:opacity-80"
        >
          © zizzyesque
        </a>
      </footer>

      {/* Global Overlays */}
      <CommandPalette />
      <AddMediaModal />

      {/* Toast Notifications */}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[70] flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`animate-fade-up px-4 py-2.5 text-xs font-bold shadow-lg ${
              toast.tone === "emerald"
                ? "bg-[#3f7d7e] text-[#f6f0df]"
                : toast.tone === "crimson"
                ? "bg-[#bf574f] text-[#f6f0df]"
                : "bg-[#342821] text-[#eae1c9]"
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}
