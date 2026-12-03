"use client";

import { useEffect, useState } from "react";

/** Nome do usuário via API, usado quando o layout não passa a prop. */
export function useSessionUserName(): string {
  const [name, setName] = useState("");
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => setName(data?.user?.name || ""))
      .catch(() => undefined);
  }, []);
  return name;
}
