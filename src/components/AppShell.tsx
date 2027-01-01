"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark,
  BookOpen,
  Film,
  FolderHeart,
  Home,
  Layers,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { CommandPalette } from "@/components/CommandPalette";
import { AddMediaModal } from "@/components/AddMediaModal";
import { InstallAppButton } from "@/components/InstallAppButton";
import { handlePopStateTrail, recordRouteVisit, runBackHandler } from "@/lib/nav-state";

const LEFT_NAV = [
  { href: "/", label: "Home" },
  { href: "/discover", label: "Archive" },
  { href: "/lists", label: "Franchises" },
  { href: "/editors", label: "Editor's" },
];

const RIGHT_NAV = [
  { href: "/diary", label: "Diary" },
  { href: "/my-lists", label: "My Lists" },
  { href: "/watchlist", label: "Watchlist" },
];

const MOBILE_LEFT_TABS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/discover", label: "Archive", Icon: Film },
  { href: "/lists", label: "Franchises", Icon: Layers },
];

const MOBILE_RIGHT_TABS = [
  { href: "/diary", label: "Diary", Icon: BookOpen },
  { href: "/my-lists", label: "My Lists", Icon: FolderHeart },
  { href: "/watchlist", label: "Watchlist", Icon: Bookmark },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { commandOpen, addModalOpen, setCommandOpen, toasts } = useArchive();

  const isHome = pathname === "/";

  // Track in-app route trail so Back/Esc cleanly pops to parent instead of bouncing randomly
  useEffect(() => {
    const onPopState = () => handlePopStateTrail();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      recordRouteVisit(window.location.pathname + window.location.search);
    }
  }, [pathname]);

  // Global Esc shortcut -> go up to logical parent (never blind router.back())
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (commandOpen || addModalOpen) return;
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
      if (pathname === "/") return;
      if (runBackHandler()) return;
      // Fallback: deterministic logical parent by URL (never jumps to random prior pages)
      const params =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      if (
        (pathname === "/my-lists" || pathname === "/editors" || pathname === "/lists") &&
        params?.get("list")
      ) {
        router.replace(pathname, { scroll: false });
      } else {
        router.push("/");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, addModalOpen, pathname, router]);

  const renderBrandWordmark = (sizeClass: string) => (
    <span
      className={`font-brand inline-block font-black leading-none tracking-[0.02em] ${sizeClass}`}
    >
      <span className="text-[#bf574f]">pop-</span>
      <span className="text-[#3f7d7e]">culture</span>
    </span>
  );

  // Reset mobile inner scroll container to top on pathname change (unless restored by page)
  useEffect(() => {
    const el = document.getElementById("app-scroll");
    if (el && window.getComputedStyle(el).overflowY === "auto") {
      el.scrollTop = 0;
    }
  }, [pathname]);

  return (
    <div className="fixed inset-0 z-10 flex flex-col overflow-hidden bg-[#eae1c9] text-[#342821] lg:static lg:inset-auto lg:min-h-screen lg:overflow-visible">
      {/* Solid cream top strip (clears iOS status bar blur consistently on ALL pages) */}
      <div
        aria-hidden="true"
        className="h-[calc(env(safe-area-inset-top)+0.75rem)] shrink-0 bg-[#eae1c9] lg:hidden"
      />

      {/* Cream Retro Header with Split Nav & Huge Centered Wordmark (No Logo) */}
      <header
        className={`z-40 shrink-0 bg-[#eae1c9] lg:sticky lg:top-0 ${
          isHome ? "" : "hidden lg:block"
        }`}
      >
        <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 border-b border-dashed border-[#5c4b3f]/45 py-2.5 sm:gap-3 sm:py-4 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-4 lg:py-5">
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
              {renderBrandWordmark("text-[18px] sm:text-[26px] lg:text-[32px]")}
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
                <InstallAppButton />
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className="hidden h-8 w-8 items-center justify-center rounded-sm text-[#342821] transition-colors hover:bg-[#ded2b4] hover:text-[#bf574f] lg:flex"
                  aria-label="Search archive"
                  title="Search (⌘K)"
                >
                  <Search className="h-4 w-4" />
                </button>
                <Link
                  href="/editors"
                  className={`flex h-8 w-8 items-center justify-center rounded-sm transition-colors lg:hidden ${
                    pathname.startsWith("/editors")
                      ? "bg-[#3f7d7e] text-[#f6f0df]"
                      : "text-[#342821] hover:bg-[#ded2b4] hover:text-[#bf574f]"
                  }`}
                  aria-label="Editor's"
                  title="Editor's"
                >
                  <Sparkles className="h-4 w-4" />
                </Link>
                <Link
                  href="/settings"
                  className={`flex h-8 w-8 items-center justify-center rounded-sm transition-colors ${
                    pathname.startsWith("/settings")
                      ? "bg-[#3f7d7e] text-[#f6f0df]"
                      : "text-[#342821] hover:bg-[#ded2b4] hover:text-[#bf574f]"
                  }`}
                  aria-label="Settings"
                  title="Settings"
                >
                  <Settings className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main content: on mobile scrolls cleanly BETWEEN solid top bar and bottom tab bar (zero iOS blur!) */}
      <main
        id="app-scroll"
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain lg:overflow-visible"
      >
        {isHome ? (
          children
        ) : (
          <div className="mx-auto flex w-full max-w-[1220px] flex-1 flex-col px-3 py-4 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (sits cleanly as a flex sibling below <main>; desktop untouched) */}
      <nav
        aria-label="Primary navigation"
        className="z-40 shrink-0 border-t border-dashed border-[#5c4b3f]/40 bg-[#f6f0df] pb-[max(env(safe-area-inset-bottom),0.9rem)] shadow-[0_-4px_14px_-8px_rgba(36,27,22,0.18)] lg:hidden"
      >
        <div className="mx-auto grid h-[54px] max-w-[640px] grid-cols-7 items-stretch px-2.5">
          {MOBILE_LEFT_TABS.map(({ href, label, Icon }) => {
            const active =
              !commandOpen &&
              (href === "/" ? pathname === "/" : pathname.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                onClick={() => {
                  if (commandOpen) setCommandOpen(false);
                }}
                className={`relative flex min-w-0 flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? "text-[#bf574f]"
                    : "text-[#6b5a4d] hover:text-[#342821]"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 top-0 h-[2px] bg-[#bf574f]"
                  />
                )}
                <Icon
                  className="h-[17px] w-[17px] shrink-0"
                  strokeWidth={active ? 2.35 : 1.85}
                />
                <span className="whitespace-nowrap font-display text-[8.5px] font-bold leading-none tracking-[-0.02em]">
                  {label}
                </span>
              </Link>
            );
          })}

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Search"
              className={`flex h-11 w-11 items-center justify-center rounded-full border-2 bg-[#bf574f] text-[#f6f0df] shadow-[0_6px_14px_-4px_rgba(191,87,79,0.55)] transition-transform active:scale-95 ${
                commandOpen
                  ? "border-[#342821] ring-2 ring-[#bf574f]/40"
                  : "border-[#eae1c9]"
              }`}
            >
              <Search className="h-[19px] w-[19px]" strokeWidth={2.4} />
            </button>
          </div>

          {MOBILE_RIGHT_TABS.map(({ href, label, Icon }) => {
            const active = !commandOpen && pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => {
                  if (commandOpen) setCommandOpen(false);
                }}
                className={`relative flex min-w-0 flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? "text-[#bf574f]"
                    : "text-[#6b5a4d] hover:text-[#342821]"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 top-0 h-[2px] bg-[#bf574f]"
                  />
                )}
                <Icon
                  className="h-[17px] w-[17px] shrink-0"
                  strokeWidth={active ? 2.35 : 1.85}
                />
                <span className="whitespace-nowrap font-display text-[8.5px] font-bold leading-none tracking-[-0.02em]">
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Global Overlays */}
      <CommandPalette />
      <AddMediaModal />

      {/* Toast Notifications */}
      <div className="pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-3 z-[70] flex flex-col gap-2 lg:bottom-5 lg:right-5">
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
