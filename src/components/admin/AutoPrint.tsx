"use client";

import { useEffect } from "react";

/** Prints once the page and its images (the ticket logo) have loaded. */
export function AutoPrint() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const print = () => {
      timer = setTimeout(() => window.print(), 300);
    };
    if (document.readyState === "complete") print();
    else window.addEventListener("load", print, { once: true });
    return () => {
      window.removeEventListener("load", print);
      clearTimeout(timer);
    };
  }, []);
  return null;
}
