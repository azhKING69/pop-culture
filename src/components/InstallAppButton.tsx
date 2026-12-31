"use client";

import React, { useEffect, useState } from "react";
import { Download, MoreVertical, PlusSquare, Share, X } from "lucide-react";
import { ModalPortal } from "@/components/ModalPortal";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppButton() {
  const [visible, setVisible] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (standalone) {
      setVisible(false);
      return;
    }

    const ua = window.navigator.userAgent || "";
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIos(iosDevice);
    setVisible(true);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setHelpOpen(false);
      setVisible(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (!visible) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setDeferredPrompt(null);
          setVisible(false);
        }
        return;
      } catch {
        // fall through to manual guide
      }
    }
    setHelpOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label={isIos ? "Add to Home Screen" : "Install app"}
        title={isIos ? "Add to Home Screen" : "Install app"}
        className="flex h-8 w-8 items-center justify-center rounded-sm text-[#342821] transition-colors hover:bg-[#ded2b4] hover:text-[#bf574f] lg:hidden"
      >
        <Download className="h-4 w-4" />
      </button>

      {helpOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-[#342821]/60 p-4 backdrop-blur-[2px]"
            onClick={() => setHelpOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Add pop-culture to Home Screen"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs border-2 border-[#342821] bg-[#eae1c9] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 bg-[#bf574f] px-4 py-3 text-[#f6f0df]">
                <span className="font-brand text-[11px] font-black uppercase tracking-[0.06em]">
                  {isIos ? "Add to Home Screen" : "Install App"}
                </span>
                <button
                  type="button"
                  onClick={() => setHelpOpen(false)}
                  aria-label="Close"
                  className="p-0.5 text-[#f6f0df] hover:text-[#342821]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 p-4 text-xs text-[#342821]">
                {isIos ? (
                  <>
                    <div className="flex items-center gap-3 border border-[#5c4b3f]/25 bg-[#f6f0df] p-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center bg-[#3f7d7e] text-[#f6f0df]">
                        <Share className="h-3.5 w-3.5" />
                      </span>
                      <span>
                        Tap <strong>Share</strong> in Safari&apos;s toolbar.
                      </span>
                    </div>
                    <div className="flex items-center gap-3 border border-[#5c4b3f]/25 bg-[#f6f0df] p-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center bg-[#342821] text-[#eae1c9]">
                        <PlusSquare className="h-3.5 w-3.5" />
                      </span>
                      <span>
                        Tap <strong>Add to Home Screen</strong>.
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-3 border border-[#5c4b3f]/25 bg-[#f6f0df] p-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center bg-[#3f7d7e] text-[#f6f0df]">
                      <MoreVertical className="h-3.5 w-3.5" />
                    </span>
                    <span>
                      Open browser menu and tap <strong>Install app</strong> or{" "}
                      <strong>Add to Home screen</strong>.
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setHelpOpen(false)}
                  className="ribbon-btn ribbon-btn-ink w-full justify-center"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
