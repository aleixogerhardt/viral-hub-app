"use client";

import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { swrFetcher } from "@/lib/client-api";

export function DataProvider({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher: swrFetcher,
        revalidateOnFocus: false,
        shouldRetryOnError: false,
        dedupingInterval: 5000,
      }}
    >
      {children}
    </SWRConfig>
  );
}
