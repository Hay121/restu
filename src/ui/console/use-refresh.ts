"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useTransition } from "react";

// router.refresh() tidak memberi tahu kapan selesainya. Janji dari sini baru ditepati sesudah isi layarnya berganti.
export function useRefresh(): () => Promise<void> {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const waiting = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (!isRefreshing) waiting.current.splice(0).forEach((resolve) => resolve());
  }, [isRefreshing]);
  return useCallback(
    () =>
      new Promise((resolve) => {
        waiting.current.push(resolve);
        startRefresh(() => router.refresh());
      }),
    [router],
  );
}
