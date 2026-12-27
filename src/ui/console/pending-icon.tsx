"use client";

import { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

// Ikon di dalam tautan yang mengganti isi halaman ini. Berdenyut selama isinya dibaca, supaya terlihat sentuhannya diterima.
export const PendingIcon = ({ children }: { children: ReactNode }) => <span className={useLinkStatus().pending ? "opacity-40 motion-safe:animate-pulse" : ""}>{children}</span>;
