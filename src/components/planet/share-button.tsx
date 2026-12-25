"use client";

import { Check, Copy, Link2, Loader2, Users } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { ShareError, shareTrip, stopSharing, useSyncSignals } from "@/lib/planet/sync";
import type { Trip } from "@/lib/planet/types";
import { PopoverSurface, PrimaryButton } from "./ui";
import { tripPath } from "./trip-path";

export function ShareButton({ trip }: { trip: Trip }) {
  const { share } = trip;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const unsent = useSyncSignals().unsent.has(share?.id ?? "");
  const link = share ? window.location.origin + tripPath(share.id) : "";

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Some browsers only allow copying straight from a click. The link is
      // on screen by now, selected and ready to copy by hand.
      field.current?.select();
    }
  };

  const attempt = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      await action();
    } catch (error) {
      setFailure(
        error instanceof ShareError
          ? error.message
          : "That didn’t work. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover.Root onOpenChange={() => setFailure(null)}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="pl-press flex h-7 items-center gap-1.5 rounded-md px-2 text-(--pl-text-2) hover:bg-(--pl-fill) hover:text-(--pl-text) data-[state=open]:bg-(--pl-fill) data-[state=open]:text-(--pl-text) max-md:h-9"
        >
          {share ? (
            <Users className="size-3.5" strokeWidth={1.75} />
          ) : (
            <Link2 className="size-4" strokeWidth={1.75} />
          )}
          {share ? "Shared" : "Share"}
        </button>
      </Popover.Trigger>
      <PopoverSurface align="end" aria-label="Share this trip" className="w-80">
        <div className="p-2.5">
          <h2 className="text-[14px] font-medium">Plan it together</h2>
          <p className="mt-0.5 text-(--pl-text-2)">
            Anyone with the link can view and edit this trip. No account needed.
          </p>
          {share ? (
            <div className="mt-3 flex h-9 items-center rounded-lg bg-(--pl-fill) pr-1 pl-2.5 max-md:h-11">
              <input
                ref={field}
                readOnly
                aria-label="Link to this trip"
                value={link}
                onFocus={(event) => event.target.select()}
                className="min-w-0 flex-1 truncate bg-transparent text-(--pl-text-2)"
              />
              <PrimaryButton onClick={() => copy(link)} className="h-7! w-20 rounded-md! px-0! max-md:h-9!">
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
              </PrimaryButton>
            </div>
          ) : (
            <PrimaryButton
              disabled={busy}
              onClick={() =>
                attempt(async () => {
                  const id = await shareTrip(trip);
                  await copy(window.location.origin + tripPath(id));
                })
              }
              className="mt-3 w-full max-md:h-11"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
              Create link
            </PrimaryButton>
          )}
          {failure && (
            <p role="alert" className="mt-2 text-(--pl-danger)">
              {failure}
            </p>
          )}
          {unsent && (
            <p role="status" className="mt-2 text-(--pl-warn)">
              Your latest changes haven’t been sent yet. They’re safe in this browser and will go out as soon as they can.
            </p>
          )}
        </div>
        {share?.ownerKey && (
          <div className="border-t border-(--pl-line) pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => attempt(() => stopSharing(trip))}
              className="h-8 w-full rounded-lg px-2.5 text-left text-(--pl-text-2) hover:bg-(--pl-fill) hover:text-(--pl-text) max-md:h-11"
            >
              Stop sharing
            </button>
          </div>
        )}
      </PopoverSurface>
    </Popover.Root>
  );
}
