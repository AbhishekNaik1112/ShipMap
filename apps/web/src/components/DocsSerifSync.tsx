"use client";

import { useEffect } from "react";

export function DocsSerifSync() {
  useEffect(() => {
    const input = document.getElementById(
      "docs-serif-toggle"
    ) as HTMLInputElement | null;
    if (!input) return;

    try {
      const saved = window.localStorage.getItem("shipmap-docs-serif");
      if (saved === "1") {
        input.checked = true;
      }
    } catch {
      // Ignore storage access failures
    }

    function handleChange() {
      if (!input) return;
      try {
        window.localStorage.setItem(
          "shipmap-docs-serif",
          input.checked ? "1" : "0"
        );
      } catch {
        // Ignore storage access failures
      }
    }

    input.addEventListener("change", handleChange);
    return () => input.removeEventListener("change", handleChange);
  }, []);

  return null;
}
