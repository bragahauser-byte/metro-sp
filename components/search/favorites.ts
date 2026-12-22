"use client";

// Estações favoritas ("Favoritar" no painel da estação, como no Figma 04.6). Ficam só neste
// navegador (localStorage), sem conta e sem servidor; aparecem no topo da busca.
import { useSyncExternalStore } from "react";

const KEY = "metro:favoritas";
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: string[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Sem armazenamento (aba privada): vale só nesta visita.
  }
  listeners.forEach((l) => l());
}

export function toggleFavorite(slug: string) {
  const cur = read();
  write(cur.includes(slug) ? cur.filter((s) => s !== slug) : [slug, ...cur].slice(0, 12));
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const EMPTY: string[] = [];

export function useFavorites(): string[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
