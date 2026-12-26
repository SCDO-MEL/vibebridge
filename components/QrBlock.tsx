"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function QrBlock({ value, label }: { value: string; label: string }) {
  const [src, setSrc] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, {
      margin: 1,
      width: 220,
      color: { dark: "#07110c", light: "#f4fff9" },
    }).then((url) => {
      if (!cancelled) setSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <div className="flex flex-col items-center gap-2">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={label} className="h-[180px] w-[180px] rounded-2xl bg-white p-2" />
      ) : (
        <div className="h-[180px] w-[180px] animate-pulse rounded-2xl bg-white/10" />
      )}
      <p className="text-xs text-[var(--muted)]">{label}</p>
    </div>
  );
}
