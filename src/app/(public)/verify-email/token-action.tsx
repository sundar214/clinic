"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, FormError, Notice, type ApiError } from "@/components/form";

export function TokenAction({ token }: { token: string }) {
  const [state, setState] = useState<"working" | "done" | ApiError>("working");
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    api("/api/auth/verify-email", "POST", { token }).then(() => setState("done")).catch((e) => setState(e));
  }, [token]);
  if (state === "working") return <p className="text-ink-soft">Confirming…</p>;
  if (state === "done") {
    return (
      <div className="space-y-4">
        <Notice>Your email is confirmed and your clinic is active.</Notice>
        <Link href="/login" className="btn btn-primary">Sign in to set up your clinic</Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <FormError error={state} />
      <p className="text-sm text-ink-soft">Try signing in. If your clinic still needs confirming, you can ask for a new link from the registration page.</p>
      <Link href="/login" className="link">Go to sign in</Link>
    </div>
  );
}
