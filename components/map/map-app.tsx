"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Card } from "@/components/ui/card";
import { FigmaIcons, IconButton, Icons } from "@/components/ui/button";
import { LineBadge } from "@/components/ui/line-badge";
import { BetaTag } from "@/components/ui/site-chrome";
import { MetroTile } from "@/components/ui/metro-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { StaticBadge } from "@/components/ui/static-badge";
import { nearestStations } from "@/components/geo/nearest";
import { useGeolocation } from "@/components/geo/use-geolocation";
import { checkPermission, requestLocation, startWatch, useLocation } from "@/components/geo/location";
import { LocationNotice } from "@/components/geo/location-help";
import { haversine } from "@/lib/geo/walk";
import { type Route } from "@/components/route/plan";
import { type RouteOutcome, RoutePlanner, initialOutcome } from "@/components/route/route-planner";
import { type Spot, decodeSpot, encodeSpot } from "@/components/search/place-search";
import { FindView } from "@/components/search/find-view";
import { addRecent } from "@/components/search/recents";
import { useOps } from "@/components/ops/use-ops";
import { NowView, alertLines } from "@/components/ops/status-view";
import { AboutPanel } from "./about-panel";
import { BottomSheet, type Snap } from "./bottom-sheet";
import { notices } from "./line-notes";
import { type LngLat, RAIL_LINES, lineById, lines, stationBySlug } from "./network";
import type { WalkEnd } from "./network-renderer";
import { AlertsView, LineView, LinesGrid, NearView, PlaceView, StationView } from "./panels";
import { Splash } from "./splash";
import { AlertChip, FLOAT_STYLE, MenuList, RoundButton, SearchField, StationSheet, ZoomPill } from "./mobile-ui";
import { type MapMode, SubwayMap, type SubwayMapHandle } from "./subway-map";

type Panel = "home" | "menu" | "lines" | "line" | "station" | "place" | "near" | "alerts" | "now" | "find" | "search" | "sobre";
type PlaceSpot = Extract<Spot, { kind: "place" }>;

const DESKTOP = "(min-width: 768px)";
function subscribeDesktop(cb: () => void) {
  const mq = matchMedia(DESKTOP);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** Um só lugar para o conteúdo do painel: cartão no desktop, folha no celular. */
function useIsDesktop() {
  return useSyncExternalStore(subscribeDesktop, () => matchMedia(DESKTOP).matches, () => false);
}

// ---------------------------------------------------------------- peças

/** Os dois jeitos de ver a rede, sempre nesta ordem e com estes nomes (celular e desktop). */
const MODES: { id: MapMode; label: string; sub: string }[] = [
  { id: "esquematico", label: "Esquemático", sub: "diagrama da rede" },
  { id: "real", label: "Geográfico", sub: "traçado real nas ruas" },
];

/** Modo do mapa no cartão do desktop e no painel Linhas. Geográfico continua sendo o padrão. */
function ModeTabs({ mode, onChange }: { mode: MapMode; onChange: (m: MapMode) => void }) {
  const tabs = MODES;
  return (
    <div className="grid grid-cols-2 border-t border-rule" role="group" aria-label="Tipo de mapa">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={mode === t.id}
          onClick={() => onChange(t.id)}
          className="-mt-px min-h-control border-t-2 border-transparent pt-1 text-left aria-pressed:border-ink"
        >
          <span className={`block text-xs font-bold ${mode === t.id ? "text-ink" : "text-ink-muted"}`}>{t.label}</span>
          <span className="block text-xs text-ink-muted">{t.sub}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Celular: controle segmentado Esquemático | Geográfico na base da tela. Troca na hora, sem
 * recarregar, e o mapa mantém o lugar e o zoom (subway-map.tsx). Rádio nativo: setas trocam.
 */
function ModeSwitch({ mode, onChange }: { mode: MapMode; onChange: (m: MapMode) => void }) {
  return (
    <div
      id="troca-de-modo"
      role="radiogroup"
      aria-label="Tipo de mapa"
      className="pointer-events-auto grid h-[44px] shrink-0 grid-cols-2 bg-surface p-[4px]"
      style={{ ...FLOAT_STYLE, borderRadius: 999 }}
    >
      {MODES.map((m) => {
        const on = mode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(m.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                const next = MODES.find((x) => x.id !== m.id)!;
                onChange(next.id);
                (e.currentTarget.parentElement?.querySelector(`[data-modo="${next.id}"]`) as HTMLElement | null)?.focus();
              }
            }}
            data-modo={m.id}
            className={`flex min-w-0 items-center justify-center whitespace-nowrap px-1.5 text-sm font-semibold transition-colors duration-(--duration-fast) max-[359px]:px-1 max-[359px]:text-xs ${
              on ? "bg-ink text-bg" : "text-ink-muted hover:text-ink"
            }`}
            style={{ borderRadius: 999 }}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

/** Entrada própria do planejamento de viagem: rotular, não esconder atrás da lupa. */
function RoutesButton({ onClick, wide = false }: { onClick: () => void; wide?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Rotas: planejar viagem"
      className={`pointer-events-auto flex h-control shrink-0 items-center gap-1 pl-1.5 pr-2 text-base font-semibold text-ink active:scale-95 ${wide ? "w-full bg-bg" : "bg-surface"}`}
      style={wide ? { borderRadius: 999 } : { borderRadius: 999, boxShadow: "var(--shadow-card)", border: "1px solid var(--card-border)" }}
    >
      {Icons.route}
      <span>Rotas</span>
    </button>
  );
}

/** Abre a busca (estação, endereço ou lugar). É um botão, como era o "Buscar estação". */
function SearchButton({ onClick, buttonRef, short = false }: { onClick: () => void; buttonRef?: React.Ref<HTMLButtonElement>; short?: boolean }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-label={short ? "Buscar estação ou lugar" : undefined}
      className={`flex h-control min-w-0 shrink-0 items-center gap-1 bg-bg px-1.5 text-left text-base text-ink-muted hover:text-ink ${short ? "flex-1" : "w-full"}`}
      style={{ borderRadius: 999 }}
    >
      {Icons.search}
      <span className="truncate">{short ? "Buscar" : "Buscar estação ou lugar"}</span>
    </button>
  );
}

function Brand({ onAbout }: { onAbout: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <p className="inline-flex items-center gap-1" aria-label="Metrô, versão beta">
        <MetroTile className="size-5" title="Metrô" />
        <span aria-hidden className="text-lg font-bold">
          Metrô
        </span>
        <BetaTag />
      </p>
      <ThemeToggle onAbout={onAbout} />
    </div>
  );
}

function LocateIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-2.5" aria-hidden>
      <circle cx="12" cy="12" r="3.5" fill="currentColor" />
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function AlertButton({ onClick, count, round = false }: { onClick: () => void; count: number; round?: boolean }) {
  return (
    <IconButton label={`Situação e avisos (${count})`} onClick={onClick} style={round ? { borderRadius: 999 } : undefined}>
      <span aria-hidden className="inline-flex size-3 items-center justify-center rounded-full bg-line-4 text-base font-bold text-[#111]">
        !
      </span>
    </IconButton>
  );
}

/** Aviso de projeto não oficial + atribuição dos dados do mapa, sempre visíveis (exigência da ODbL). */
function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <p className={`flex-wrap items-center gap-x-2 bg-surface/90 px-2 py-0.5 text-xs text-ink-muted backdrop-blur ${className}`}>
      <span>
        Projeto conceitual independente, não oficial e sem endosso da Companhia do Metropolitano de São Paulo; marca usada com autorização. Informações oficiais em{" "}
        <a className="underline" href="https://www.metro.sp.gov.br">
          metro.sp.gov.br
        </a>
        .
      </span>
      <span>
        <a className="underline" href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>{" "}
        ·{" "}
        <a className="underline" href="https://openfreemap.org">
          OpenFreeMap
        </a>{" "}
        ·{" "}
        <a className="underline" href="https://www.openmaptiles.org">
          © OpenMapTiles
        </a>
      </span>
    </p>
  );
}

/** Grade de pontos coloridos (ícone de "Linhas" no menu do celular). */
function LinesDots() {
  const dots = ["bg-line-1", "bg-line-2", "bg-line-3", "bg-line-4", "bg-line-5", "bg-line-15", "bg-line-17", "bg-line-6", "bg-line-11"];
  return (
    <span aria-hidden className="grid grid-cols-3 gap-[3px]">
      {dots.map((d) => (
        <span key={d} className={`block size-[5px] rounded-full ${d}`} />
      ))}
    </span>
  );
}

// Relógio de minuto em minuto, sem quebrar a hidratação (no servidor não há hora).
const subscribeMinute = (cb: () => void) => {
  const id = setInterval(cb, 15_000);
  return () => clearInterval(id);
};
const minuteNow = () => Math.floor(Date.now() / 60_000);
const clockFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** "Agora": hora de São Paulo e um resumo da situação das linhas. Abre o painel Agora. */
function NowPill({ onClick, alerts }: { onClick: () => void; alerts: number }) {
  const minute = useSyncExternalStore(subscribeMinute, minuteNow, () => 0);
  const clock = minute ? clockFmt.format(new Date(minute * 60_000)) : "";
  const sub = alerts > 0 ? `${alerts} ${alerts === 1 ? "linha com alteração" : "linhas com alteração"}` : clock ? `${clock} · ver situação` : "ver situação";
  return (
    <button
      type="button"
      onClick={onClick}
      className="pointer-events-auto flex h-control-lg min-w-[160px] flex-col items-center justify-center whitespace-nowrap bg-surface px-3 text-center"
      style={{ borderRadius: 999, boxShadow: "var(--shadow-card)", border: "1px solid var(--card-border)" }}
    >
      <span className="text-sm font-bold">Agora</span>
      <span className={`text-xs ${alerts > 0 ? "font-semibold text-fg-warning" : "text-ink-muted"}`}>{sub}</span>
    </button>
  );
}

// ---------------------------------------------------------------- app

function parseView(v: string | null): { center: LngLat; zoom: number } | null {
  if (!v) return null;
  const [lng, lat, zoom] = v.split(",").map(Number);
  if (![lng, lat, zoom].every(Number.isFinite)) return null;
  if (lng < -47.6 || lng > -45.6 || lat < -24.3 || lat > -22.8) return null;
  return { center: [lng, lat], zoom };
}

const TITLES: Record<Panel, string> = {
  home: "Linhas",
  menu: "Menu",
  lines: "Linhas",
  now: "Agora",
  find: "Buscar",
  line: "Linha",
  station: "Estação",
  place: "Lugar",
  near: "Perto de você",
  alerts: "Avisos",
  search: "Rotas",
  sobre: "Sobre",
};

export function MapApp() {
  const params = useSearchParams();
  const isDesktop = useIsDesktop();
  const [initial] = useState(() => {
    const line = params.get("linha");
    const station = params.get("estacao");
    const painel = params.get("painel");
    const from = decodeSpot(params.get("de"));
    const to = decodeSpot(params.get("para"));
    const selectedLine = line && lineById.has(line) ? line : null;
    const selectedStation = station && stationBySlug.has(station) ? station : null;
    const panel: Panel =
      from || to || painel === "busca" || painel === "rota"
        ? "search"
        : painel === "sobre"
          ? "sobre"
          : painel === "perto"
            ? "near"
            : painel === "avisos"
              ? "alerts"
              : painel === "agora"
                ? "now"
                : painel === "linhas"
                  ? "lines"
              : selectedStation
                ? "station"
                : selectedLine
                  ? "line"
                  : "home";
    const snap: Snap = panel === "search" ? "expandido" : panel !== "home" ? "meio" : "recolhido";
    return { selectedLine, selectedStation, panel, snap, from, to, view: parseView(params.get("v")) };
  });
  const initialView = initial.view;
  const [outcome, setOutcome] = useState<RouteOutcome | null>(() => (initial.from && initial.to ? initialOutcome(initial.from, initial.to) : null));
  // O modo Real é sempre o padrão; o esquemático só vem se o link pedir.
  const [mode, setMode] = useState<MapMode>(params.get("modo") === "esquematico" ? "esquematico" : "real");
  const [selectedLine, setSelectedLine] = useState<string | null>(initial.selectedLine);
  const [selectedStation, setSelectedStation] = useState<string | null>(initial.selectedStation);
  const [showRail, setShowRail] = useState(() => {
    const s = initial.selectedStation ? stationBySlug.get(initial.selectedStation) : null;
    return RAIL_LINES.has(initial.selectedLine ?? "") || Boolean(s && s.linhas.every((x) => RAIL_LINES.has(x)));
  });
  const [panel, setPanel] = useState<Panel>(initial.panel);
  const [place, setPlace] = useState<PlaceSpot | null>(null);
  const [snap, setSnap] = useState<Snap>(initial.snap);
  const [announcement, setAnnouncement] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [view, setView] = useState<{ center: LngLat; zoom: number } | null>(initialView);
  const [ready, setReady] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const mapRef = useRef<SubwayMapHandle>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const searchBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const byUser = useRef(false);
  const restoreFocus = useRef(false);
  const pushed = useRef(false);
  const ignorePop = useRef(false);

  // Quando a localização chega: mira a estação mais próxima e enquadra você e ela.
  const { state: geo, request: requestGeo } = useGeolocation((lngLat) => {
    const first = nearestStations(lngLat, 1)[0];
    if (!first) return;
    setTarget(first.slug);
    const st = stationBySlug.get(first.slug)!;
    if (st.linhas.every((l) => RAIL_LINES.has(l))) setShowRail(true);
    setMode("real");
    mapRef.current?.focusPoints([lngLat, st.geo]);
  });

  const { permission } = useLocation();
  const [askNotice, setAskNotice] = useState(false);
  const autoAsked = useRef(false);
  const nearby = useMemo(() => (geo.status === "ok" ? nearestStations(geo.lngLat, 3) : []), [geo]);
  const user = geo.status === "ok" ? { lngLat: geo.lngLat, accuracy: geo.accuracy } : null;
  /** Sua posição (só no aparelho): ordena resultados e é a origem padrão das rotas. */
  const here: LngLat | null = geo.status === "ok" ? geo.lngLat : null;
  const ops = useOps();
  const changedLines = alertLines(ops);
  const alertCount = notices().length + changedLines;
  // Viés da busca de lugares: centro do mapa, só sem GPS (para não mandar sua posição a ninguém).
  const bias: LngLat | null = geo.status !== "ok" && mode === "real" && view ? view.center : null;
  // "Buscar por perto": o centro da vista do mapa (no modo real). Se o mapa está em cima de você,
  // a busca pede confirmação antes de mandar esse ponto ao serviço.
  const findNear: LngLat | null = mode === "real" ? (view?.center ?? [-46.6333, -23.5505]) : null;
  const nearIsUser = Boolean(here && findNear && haversine(here, findNear) < 1500);

  /** "Sua localização" como ponta da rota (nunca vai para o endereço da página). */
  const gpsSpot = (ll: LngLat): Spot => {
    const st = nearestStations(ll, 1)[0];
    return { kind: "place", nome: "Sua localização", detalhe: st ? `perto da estação ${stationBySlug.get(st.slug)?.nome}` : "", tipo: "gps", lngLat: ll };
  };

  const onReady = useCallback(() => setReady(true), []);

  // Celular: não existe tela "Para onde você vai?". Link antigo com o planejamento vazio abre a busca.
  useEffect(() => {
    // Só na abertura e ao trocar de layout (o layout só é conhecido no navegador).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!isDesktop && panel === "search" && !outcome?.to) setPanel("find");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop]);

  // Abertura: pede a localização assim que o mapa aparece, com um aviso curto antes do pedido do
  // navegador. Já permitida: vai direto. Já negada: não insiste (o navegador não perguntaria).
  useEffect(() => {
    if (!ready || autoAsked.current) return;
    autoAsked.current = true;
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    checkPermission().then((p) => {
      if (!alive || p === "denied") return;
      if (p !== "granted") setAskNotice(true);
      timers.push(
        setTimeout(
          () =>
            requestLocation().then((ll) => {
              if (!alive) return;
              if (ll && !initialView && !outcome) {
                const st = nearestStations(ll, 1)[0];
                if (st) {
                  setTarget(st.slug);
                  mapRef.current?.focusPoints([ll, stationBySlug.get(st.slug)!.geo]);
                  setAnnouncement(`Mapa centrado em você. Estação mais próxima: ${stationBySlug.get(st.slug)?.nome}.`);
                }
              }
              // O aviso some logo se deu certo; se não, fica um pouco para a pessoa ler.
              timers.push(setTimeout(() => alive && setAskNotice(false), ll ? 1200 : 8000));
            }),
          p === "granted" ? 0 : 700,
        ),
      );
    });
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
    // Só na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Posição contínua só com rota ativa saindo de "Sua localização"; fechou a rota, para.
  const tracking = panel === "search" && Boolean(outcome?.route) && outcome?.from?.kind === "place" && outcome.from.tipo === "gps";
  useEffect(() => (tracking ? startWatch() : undefined), [tracking]);
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setSplashGone(true), 450);
    return () => clearTimeout(id);
  }, [ready]);

  // Endereço compartilhável: modo, linha, estação, rota e a vista do mapa (?v=lng,lat,zoom).
  // Com o GPS ativo a vista NÃO vai para o endereço — ela revelaria onde você está.
  useEffect(() => {
    const u = new URLSearchParams();
    if (mode === "esquematico") u.set("modo", "esquematico");
    if (selectedLine) u.set("linha", selectedLine);
    if (selectedStation) u.set("estacao", selectedStation);
    if (panel === "search") {
      const de = encodeSpot(outcome?.from ?? null);
      const para = encodeSpot(outcome?.to ?? null);
      if (de) u.set("de", de);
      if (para) u.set("para", para);
      if (!de && !para) u.set("painel", "busca");
    }
    if (panel === "sobre") u.set("painel", "sobre");
    if (panel === "now") u.set("painel", "agora");
    if (view && geo.status === "idle") u.set("v", `${view.center[0].toFixed(4)},${view.center[1].toFixed(4)},${view.zoom.toFixed(1)}`);
    const qs = u.toString();
    window.history.replaceState(window.history.state, "", qs ? `?${qs}` : window.location.pathname);
  }, [mode, selectedLine, selectedStation, view, geo.status, panel, outcome]);

  // Botão voltar do aparelho: painel aberto (ou folha levantada) é uma entrada no histórico.
  const isOpen = panel !== "home" || (!isDesktop && snap !== "recolhido");
  useEffect(() => {
    if (isOpen && !pushed.current) {
      window.history.pushState({ mapaPainel: true }, "", window.location.href);
      pushed.current = true;
    } else if (!isOpen && pushed.current) {
      pushed.current = false;
      ignorePop.current = true;
      window.history.back();
    }
  }, [isOpen]);

  const closeAll = useCallback(() => {
    setPanel("home");
    setSelectedLine(null);
    setSelectedStation(null);
    setSnap("recolhido");
    restoreFocus.current = true;
  }, []);

  useEffect(() => {
    const onPop = () => {
      if (ignorePop.current) {
        ignorePop.current = false;
        return;
      }
      if (pushed.current) {
        pushed.current = false;
        closeAll();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [closeAll]);

  // Foco: ao abrir por toque/teclado vai para o título do painel; ao fechar volta para quem abriu.
  useEffect(() => {
    if (restoreFocus.current) {
      restoreFocus.current = false;
      const el = opener.current?.isConnected ? opener.current : searchBtn.current;
      opener.current = null;
      el?.focus({ preventScroll: true });
      return;
    }
    // Busca e rota cuidam do próprio foco (o campo de texto).
    if (!byUser.current || panel === "search" || panel === "find") {
      byUser.current = false;
      return;
    }
    byUser.current = false;
    const h = contentRef.current?.querySelector<HTMLElement>("h2");
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
  }, [panel, snap]);

  // Celular: painel novo começa do topo da folha.
  useEffect(() => {
    document.getElementById("folha-conteudo")?.scrollTo(0, 0);
  }, [panel]);

  // Rota vinda do endereço: enquadra o caminho quando o mapa estiver pronto.
  useEffect(() => {
    if (!ready) return;
    if (outcome && !initialView) focusOutcome(outcome);
    else if (initial.selectedStation && !initialView) mapRef.current?.focusStation(initial.selectedStation);
    // Só na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const routeState = useMemo(() => {
    const r: Route | null = panel === "search" ? (outcome?.route ?? null) : null;
    return r ? { trechos: new Set(r.trechos), estacoes: new Set(r.legs.flatMap((l) => l.estacoes)) } : null;
  }, [panel, outcome]);

  const walk = useMemo(() => {
    if (panel !== "search" || !outcome) return null;
    const end = (s: Spot | null, station: string | null): WalkEnd | null => {
      if (s?.kind !== "place") return null;
      const anchor = station ?? nearestStations(s.lngLat, 1)[0]?.slug;
      return anchor ? { lngLat: s.lngLat, station: anchor, dashed: Boolean(station) } : null;
    };
    const w = { from: end(outcome.from, outcome.board), to: end(outcome.to, outcome.alight) };
    return w.from || w.to ? w : null;
  }, [panel, outcome]);

  function open(p: Panel, s?: Snap) {
    if (panel === "home" && !opener.current) opener.current = document.activeElement as HTMLElement | null;
    byUser.current = true;
    setPanel(p);
    setSnap(s ?? (p === "search" || p === "find" ? "expandido" : "meio"));
  }

  const pickStation = (slug: string | null) => {
    setSelectedStation(slug);
    if (!slug) {
      if (panel === "station") {
        if (selectedLine) setPanel("line");
        else closeAll();
      }
      return;
    }
    const st = stationBySlug.get(slug);
    if (st && st.linhas.every((l) => RAIL_LINES.has(l))) setShowRail(true);
    open("station");
    setAnnouncement(`Estação ${st?.nome} selecionada no mapa.`);
    mapRef.current?.focusStation(slug);
  };

  const pickLine = (id: string) => {
    if (RAIL_LINES.has(id)) setShowRail(true);
    setSelectedLine(id);
    setSelectedStation(null);
    open("line");
    setAnnouncement(`${lineById.get(id)?.nome} destacada no mapa; as outras linhas ficam em cinza.`);
  };

  const openSearch = () => {
    setSelectedLine(null);
    setSelectedStation(null);
    open("find");
  };

  /**
   * Escolha na busca: mostra o que foi achado — a estação (com linhas, situação e "Rotas até aqui")
   * ou o lugar (com as estações mais perto). Buscar não é planejar: a rota só abre se a pessoa pedir.
   */
  const pickFind = (s: Spot) => {
    addRecent(s);
    if (s.kind === "station") {
      pickStation(s.slug);
      // Celular: enquadra de novo depois que a folha sobe, para a estação não ficar atrás dela.
      if (!isDesktop) setTimeout(() => mapRef.current?.focusStation(s.slug), 320);
      return;
    }
    setSelectedLine(null);
    setSelectedStation(null);
    setPlace(s);
    open("place");
    const st = nearestStations(s.lngLat, 1)[0];
    if (st) setTarget(st.slug);
    setAnnouncement(`${s.nome} no mapa, com as estações mais perto.`);
    // O lugar e a estação mais próxima juntos: dá para ver por onde se chega.
    const pts: LngLat[] = st ? [s.lngLat, stationBySlug.get(st.slug)!.geo] : [s.lngLat, s.lngLat];
    if (mode === "real") setTimeout(() => mapRef.current?.focusPoints(pts), isDesktop ? 0 : 320);
    else if (st) setTimeout(() => mapRef.current?.focusStation(st.slug), isDesktop ? 0 : 320);
  };

  /** Rotas: abre o planejamento vazio (origem = sua localização, se liberada). */
  const openRoutes = () => {
    setSelectedLine(null);
    setSelectedStation(null);
    setOutcome(here ? { route: null, from: gpsSpot(here), to: null, board: null, alight: null, walkOnly: false, summary: null } : null);
    open("search", "expandido");
  };

  /** "Rotas até aqui": o destino já vem preenchido (a origem fica para a pessoa dizer, ou "minha localização"). */
  const routeTo = (s: Spot) => {
    // Origem padrão: sua localização (se liberada); senão, a pessoa escolhe pela busca.
    const o: RouteOutcome = here ? initialOutcome(gpsSpot(here), s) : { route: null, from: null, to: s, board: null, alight: null, walkOnly: false, summary: null };
    setOutcome(o);
    // Com origem e destino a folha fica no meio: opções embaixo, a rota mais rápida já no mapa em cima.
    const hasRoute = Boolean(o.route || o.walkOnly);
    open("search", hasRoute && !isDesktop ? "meio" : "expandido");
    if (hasRoute) setTimeout(() => focusOutcome(o), isDesktop ? 0 : 320);
    else if (s.kind === "station") mapRef.current?.focusStation(s.slug);
    else {
      // O lugar e a estação mais próxima juntos: dá para ver por onde se chega.
      const st = nearestStations(s.lngLat, 1)[0];
      if (mode === "real" && st) mapRef.current?.focusPoints([s.lngLat, stationBySlug.get(st.slug)!.geo]);
      else focusOutcome(o);
    }
  };

  const locate = () => {
    open("near");
    requestGeo();
  };

  /** Toque num passo da rota: o mapa vai até ele (estações do trecho e pontos a pé). */
  function focusStep(step: { stations: string[]; points: LngLat[] }) {
    // Celular: a folha desce até a metade para o trecho aparecer no mapa.
    if (!isDesktop && snap === "expandido") setSnap("meio");
    const real = mode === "real";
    const pts: LngLat[] = step.stations.map((slug) => {
      const s = stationBySlug.get(slug)!;
      return real ? s.geo : s.schem;
    });
    if (real) pts.push(...step.points);
    // Espera a folha terminar de descer: o enquadramento desconta a altura real dela.
    const go = () => (pts.length === 1 ? mapRef.current?.focusPoints([pts[0], pts[0]]) : pts.length && mapRef.current?.focusPoints(pts));
    if (!isDesktop && snap === "expandido") setTimeout(go, 320);
    else go();
    if (step.stations.some((s) => stationBySlug.get(s)?.linhas.every((l) => RAIL_LINES.has(l)))) setShowRail(true);
  }

  function focusOutcome(o: RouteOutcome) {
    const pts: LngLat[] = [];
    const real = mode === "real";
    const stationPt = (slug: string) => {
      const s = stationBySlug.get(slug)!;
      return real ? s.geo : s.schem;
    };
    if (o.route) {
      o.route.legs.flatMap((l) => l.estacoes).forEach((s) => pts.push(stationPt(s)));
      if (o.route.legs.some((l) => RAIL_LINES.has(l.linha))) setShowRail(true);
    }
    for (const s of [o.from, o.to]) {
      if (s?.kind === "station") pts.push(stationPt(s.slug));
      else if (s?.kind === "place" && real) pts.push(s.lngLat);
      else if (s?.kind === "place") {
        const n = nearestStations(s.lngLat, 1)[0];
        if (n) pts.push(stationPt(n.slug));
      }
    }
    if (pts.length) mapRef.current?.focusPoints(pts);
  }

  /** Esc (e o voltar do painel): volta um nível; no início, recolhe a folha. */
  const back = useCallback(() => {
    if (panel === "station" && selectedLine) {
      setSelectedStation(null);
      setPanel("line");
    } else if (panel !== "home") {
      closeAll();
    } else if (snap !== "recolhido") {
      setSnap("recolhido");
      restoreFocus.current = true;
    }
  }, [panel, selectedLine, snap, closeAll]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      back();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [back]);

  const walkTo = selectedStation ? (nearby.find((n) => n.slug === selectedStation) ?? null) : null;

  const linesGrid = <LinesGrid showRail={showRail} onToggleRail={setShowRail} onPickLine={pickLine} />;

  const content = (
    <div key={panel} className="anim-panel">
      {panel === "home" && linesGrid}
      {panel === "lines" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Linhas</h2>
            <IconButton variant="plain" label="Fechar linhas" onClick={closeAll}>
              {Icons.close}
            </IconButton>
          </div>
          <ModeTabs mode={mode} onChange={setMode} />
          {linesGrid}
        </div>
      )}
      {panel === "now" && <NowView onBack={closeAll} />}
      {panel === "menu" && (
        <MenuList
          brand={
            <p className="inline-flex items-center gap-1" aria-label="Metrô, versão beta">
              <MetroTile className="size-5" title="Metrô" />
              <span aria-hidden className="text-lg font-bold">
                Metrô
              </span>
              <BetaTag />
            </p>
          }
          items={[
            { label: "Linhas", detail: "Todas as linhas e trens no mapa", icon: <LinesDots />, onClick: () => open("lines") },
            {
              label: "Situação e avisos",
              detail: alertCount ? `${alertCount} ${alertCount === 1 ? "aviso" : "avisos"}` : "Situação agora e comunicados",
              icon: <span className="inline-flex size-[20px] items-center justify-center rounded-full bg-line-4 text-sm font-bold text-[#111]">!</span>,
              onClick: () => open("alerts"),
            },
            {
              label: "Ajustes",
              detail: "Tema, texto, contraste, movimento e voz",
              icon: Icons.settings,
              render: (row) => (
                <ThemeToggle
                  onAbout={() => open("sobre")}
                  trigger={({ label, open: openSettings }) => (
                    <button type="button" aria-label={label} aria-haspopup="dialog" className="block w-full active:bg-ink/5" onClick={openSettings}>
                      {row}
                    </button>
                  )}
                />
              ),
            },
            { label: "Sobre e fontes", detail: "Projeto conceitual, dados e créditos", icon: FigmaIcons.mapPin("size-icon-sm"), onClick: () => open("sobre") },
          ]}
        />
      )}
      {panel === "find" && isDesktop && <FindView near={findNear} bias={bias} rankRef={here} nearIsUser={nearIsUser} onPick={pickFind} onClose={closeAll} />}
      {panel === "line" && selectedLine && (
        <LineView id={selectedLine} selectedStation={selectedStation} onBack={closeAll} onPickStation={(s) => pickStation(s)} />
      )}
      {panel === "station" && selectedStation && !isDesktop && (
        <StationSheet
          slug={selectedStation}
          walk={walkTo}
          onPickLine={pickLine}
          onPickStation={(s) => pickStation(s)}
          onRoute={() => routeTo({ kind: "station", slug: selectedStation })}
        />
      )}
      {panel === "station" && selectedStation && isDesktop && (
        <StationView
          slug={selectedStation}
          walk={walkTo}
          onBack={back}
          onPickLine={pickLine}
          onPickStation={(s) => pickStation(s)}
          onRoute={() => routeTo({ kind: "station", slug: selectedStation })}
        />
      )}
      {panel === "place" && place && (
        <PlaceView spot={place} onBack={closeAll} onRoute={() => routeTo(place)} onPickStation={(s) => pickStation(s)} />
      )}
      {panel === "near" && (
        <NearView
          geo={geo}
          nearby={nearby}
          target={target}
          onRetry={requestGeo}
          onBack={closeAll}
          onPick={(s) => {
            setTarget(s);
            pickStation(s);
          }}
        />
      )}
      {panel === "search" && (
        <RoutePlanner
          initialFrom={outcome?.from ?? initial.from}
          initialTo={outcome?.to ?? initial.to}
          bias={bias}
          here={here}
          permission={permission}
          gpsSpot={gpsSpot}
          onFocusStep={focusStep}
          onChosen={(o) => {
            // Celular: a folha desce e a rota aparece inteira no mapa, como no Google Maps.
            if (isDesktop) return focusOutcome(o);
            setSnap("recolhido");
            setTimeout(() => focusOutcome(o), 320);
          }}
          autoFocus={!outcome?.from || !outcome?.to}
          sheet={!isDesktop}
          onStart={(o) => {
            // "Iniciar viagem": a folha desce e o mapa mostra o embarque (com você, se o GPS estiver ligado).
            setSnap("recolhido");
            const first = o.route?.legs[0]?.estacoes[0] ?? o.board;
            setTimeout(() => {
              if (!first) return focusOutcome(o);
              const st = stationBySlug.get(first)!;
              if (here && mode === "real") mapRef.current?.focusPoints([here, st.geo]);
              else mapRef.current?.focusStation(first);
            }, 320);
            setAnnouncement(`Viagem iniciada. Embarque em ${first ? stationBySlug.get(first)?.nome : "sua estação"}.`);
          }}
          onBack={closeAll}
          onResult={(o) => {
            setOutcome(o);
            if (o.route || o.walkOnly) {
              // Celular: com a rota achada a folha desce até o meio — opções embaixo, rota e modo do mapa em cima.
              if (!isDesktop && snap === "expandido") {
                setSnap("meio");
                setTimeout(() => focusOutcome(o), 320);
              } else focusOutcome(o);
              setAnnouncement(o.route ? `Rota destacada no mapa: cerca de ${o.route.minutos} minutos na rede.` : "Destino perto: dá para ir a pé.");
            } else if (o.to?.kind === "station" && !o.from) {
              mapRef.current?.focusStation(o.to.slug);
            } else if (o.to?.kind === "place" && !o.from) {
              focusOutcome(o);
            }
          }}
        />
      )}
      {panel === "alerts" && <AlertsView onBack={closeAll} onPickLine={pickLine} onNow={() => open("now")} />}
      {panel === "sobre" && <AboutPanel onBack={closeAll} />}
    </div>
  );

  // Celular: com o painel fechado não há folha — só os botões sobre o mapa, como no Live Subway Map.
  const sheetOpen = panel !== "home" && panel !== "find";
  const switchOverSheet = snap !== "expandido" && (panel === "station" || panel === "line" || panel === "place");
  const summary = panel === "search" ? (outcome?.summary ?? null) : null;
  const peek =
    snap === "recolhido" && summary ? (
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            setSnap("meio");
            // A folha sobe: enquadra a rota de novo no espaço que sobra.
            if (outcome) setTimeout(() => focusOutcome(outcome), 320);
          }}
          className="flex min-h-control min-w-0 flex-1 flex-col items-start text-left"
          aria-label={`Rota de ${summary.minutos} minutos. Ver passo a passo`}
        >
          <span className="text-xl font-semibold">
            {summary.aPe ? `A pé · ${summary.minutos} min` : `${summary.minutos} min`}
            {summary.horario && <span className="ml-1 text-sm font-normal text-fg-subtle">{summary.horario}</span>}
          </span>
          <span className="flex items-center gap-0.5 text-sm font-semibold text-primary">
            {summary.linhas.map((l, i) => (
              <LineBadge key={i} line={l} size="xs" />
            ))}
            <span className={summary.linhas.length ? "ml-0.5" : ""}>Ver passo a passo</span>
          </span>
        </button>
      </div>
    ) : snap === "recolhido" ? (
      <button type="button" onClick={() => setSnap("meio")} className="flex min-h-control w-full items-center text-left text-lg font-semibold">
        {panel === "station" && selectedStation ? stationBySlug.get(selectedStation)?.nome : panel === "place" && place ? place.nome : TITLES[panel]}
      </button>
    ) : null;

  return (
    <main className="fixed inset-0 overflow-hidden bg-bg">
      <h1 className="sr-only">Mapa da rede de metrô e trens de São Paulo</h1>

      {isDesktop ? (
        /* Desktop: cartão flutuante no canto, como no Live Subway Map. */
        <aside className="absolute left-2 top-2 z-10 flex max-h-[calc(100%-80px)] w-44 flex-col" aria-label="Painel do mapa">
          <Card className="flex min-h-0 flex-col gap-2 p-3">
            <Brand onAbout={() => open("sobre")} />
            {panel === "home" && (
              <>
                <ModeTabs mode={mode} onChange={setMode} />
                <SearchButton onClick={openSearch} buttonRef={searchBtn} />
                <RoutesButton onClick={openRoutes} wide />
              </>
            )}
            <div ref={contentRef} className="-mx-3 min-h-0 overflow-y-auto px-3 pb-0.5">
              {content}
            </div>
            <StaticBadge />
          </Card>
        </aside>
      ) : (
        /*
         * Celular (Figma 04.1/04.2/04.6): campo "Buscar estação" (52 px) e círculo de 44 px no alto.
         * Sem painel o círculo abre o menu (marca, linhas, avisos, ajustes, sobre); com painel, fecha.
         * Na rota (04.4/04.5) só o fechar. Abaixo, o chip de situação quando há alteração publicada.
         * Margens das telas do Figma (regra da dona do projeto, 22/12/2026): 60 px em cima, 16 nas laterais, 40 embaixo.
         */
        <div className="pointer-events-none absolute inset-x-0 z-20 px-2" style={{ top: "max(60px, calc(env(safe-area-inset-top, 0px) + 16px))" }}>
          {panel === "find" ? (
            <FindView floating near={findNear} bias={bias} rankRef={here} nearIsUser={nearIsUser} onPick={pickFind} onClose={closeAll} />
          ) : (
            <div id="barra-do-mapa" className="flex flex-col items-start gap-1.5">
              <div className="flex w-full items-center justify-between gap-1.5">
                {/* Na rota (04.4/04.5) o alto só tem o fechar: o modo fica ali, sem cobrir a rota nem a folha. */}
                {panel === "search" ? <ModeSwitch mode={mode} onChange={setMode} /> : <SearchField onClick={openSearch} buttonRef={searchBtn} />}
                {panel === "home" ? (
                  <RoundButton label="Menu: linhas, avisos, ajustes e sobre" onClick={() => open("menu")}>
                    {FigmaIcons.menu("size-icon-sm")}
                  </RoundButton>
                ) : (
                  <RoundButton label={`Fechar ${TITLES[panel].toLowerCase()}`} onClick={closeAll}>
                    {FigmaIcons.x("size-icon-sm")}
                  </RoundButton>
                )}
              </div>
              {panel === "home" && <AlertChip onClick={() => open("alerts")} />}
              <StaticBadge className="pointer-events-auto" />
            </div>
          )}
        </div>
      )}

      {askNotice && (
        <div className="pointer-events-none absolute inset-x-1 top-[124px] z-20 flex justify-center md:inset-x-auto md:right-2 md:top-2">
          <LocationNotice geo={geo} onClose={() => setAskNotice(false)} />
        </div>
      )}

      {/* Base da tela. Celular: botões sobre o mapa (ou a folha) e o aviso. Desktop: botões à direita. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-stretch gap-1 md:inset-x-auto md:right-2 md:bottom-6">
        {isDesktop ? (
          <div className="pointer-events-auto flex flex-col items-end gap-1">
            <AlertButton count={alertCount} onClick={() => open("alerts")} />
            <IconButton label="Estação mais perto de mim" onClick={locate}>
              <LocateIcon />
            </IconButton>
            <IconButton label="Aproximar" onClick={() => mapRef.current?.zoomBy(1)}>
              <span aria-hidden className="text-lg font-bold">
                +
              </span>
            </IconButton>
            <IconButton label="Afastar" onClick={() => mapRef.current?.zoomBy(-1)}>
              <span aria-hidden className="text-lg font-bold">
                −
              </span>
            </IconButton>
          </div>
        ) : sheetOpen ? (
          <>
            {/* Com estação, lugar ou rota abertos (folha baixa), o modo continua à mão, sem cobrir a folha. */}
            {switchOverSheet && (
              <div className="flex px-2">
                <ModeSwitch mode={mode} onChange={setMode} />
              </div>
            )}
            <BottomSheet title={TITLES[panel]} snap={snap} onSnap={setSnap} peek={peek} onEscape={back} mid={panel === "station" ? "min(58dvh, 470px)" : "40dvh"}>
              <div ref={contentRef}>{content}</div>
            </BottomSheet>
          </>
        ) : (
          <>
            {/* 04.1: zoom (44 × 88) e localização (44) à direita; Esquemático | Geográfico na mesma linha da localização; 40 px até a base do mapa. */}
            <div className="flex flex-col items-end gap-1 px-2 pb-5">
              <ZoomPill onZoom={(d) => mapRef.current?.zoomBy(d)} />
              <div className="flex w-full items-center justify-between gap-1.5">
                <ModeSwitch mode={mode} onChange={setMode} />
                <RoundButton label="Estação mais perto de mim" onClick={locate}>
                  {FigmaIcons.locate("size-icon-sm")}
                </RoundButton>
              </div>
            </div>
          </>
        )}
        <Disclaimer className="pointer-events-auto flex md:hidden" />
      </div>
      {isDesktop && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center">
          <NowPill alerts={changedLines} onClick={() => open("now")} />
        </div>
      )}
      <Disclaimer className="absolute inset-x-0 bottom-0 z-10 hidden md:flex" />
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      {/* Alternativa em texto do mapa: o mapa nunca é o único caminho. */}
      <div id="mapa-alternativa" className="sr-only">
        Mapa da rede com {lines.length} linhas de metrô, monotrilho e trem. O mesmo conteúdo está em texto no painel: linhas, estações
        e rotas. Modo atual: {mode === "real" ? "geográfico" : "esquemático"}.
        {selectedLine ? ` Linha destacada: ${lineById.get(selectedLine)?.nome}.` : ""}
        {selectedStation ? ` Estação selecionada: ${stationBySlug.get(selectedStation)?.nome}.` : ""}
      </div>
      {/* O mapa vem depois dos painéis no DOM: o Tab passa primeiro pela busca e pelos controles. */}
      <SubwayMap
        ref={mapRef}
        mode={mode}
        showRail={showRail}
        selectedLine={selectedLine}
        selectedStation={selectedStation}
        user={user}
        target={target}
        route={routeState}
        walk={walk}
        onReady={onReady}
        onStationClick={pickStation}
        initialView={initialView}
        onViewChange={setView}
      />
      {!splashGone && <Splash leaving={ready} />}
    </main>
  );
}
