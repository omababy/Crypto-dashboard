import { useState, useEffect, useCallback } from "react";

// Real deployed web app (not a Claude artifact sandbox) — plain
// localStorage is the correct persistence tool here.
export function useStoredJSON(key, fallback) {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw));
    } catch (e) { /* not set yet, or storage unavailable */ }
  }, [key]);
  const update = useCallback((next) => {
    setValue(next);
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch (e) { /* storage full/unavailable */ }
  }, [key]);
  return [value, update];
}
