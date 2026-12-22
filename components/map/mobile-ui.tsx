"use client";

// Peças do mapa no celular, iguais ao Figma "App Metrô SP" (21/12/2026):
// 04.1 Mapa — Rede (85:3581), 04.2 Buscar estação (85:3512) e 04.6 Estação selecionada (15:296).
// Medidas do Figma: campo 52 px (raio 20), botões redondos de 44 px, chip de 36 px, sombra
// "Sombra/Card" (0 1 16 #89898940), fio #EDEDED, primária #0143D5, blocos de ação de 120 px (raio 24).

import type { ReactNode, Ref } from "react";
import { FigmaIcons, StatusIcon } from "@/components/ui/button";
import { LineBadge } from "@/components/ui/line-badge";
import { StatusChip } from "@/components/ui/status-chip";
import { useOps } from "@/components/ops/use-ops";
import { statusByLine } from "@/components/ops/status-view";
import { type Nearby, formatDistance } from "@/components/geo/nearest";
import { toggleFavorite, useFavorites } from "@/components/search/favorites";
import { schedule } from "@/components/route/plan";
import { isAlert, type LineStatus } from "@/lib/ops/status";
import { stationHoursToday } from "@/lib/schedule/hours";
import { DAY_LABEL, serviceTime } from "@/lib/time/sao-paulo";
import { lineById, neighborsOf, stationBySlug } from "./network";

export const FLOAT_STYLE = {
  boxShadow: "var(--shadow-float)",
  border: "1px solid var(--hairline)",
} as const;

/** Nome curto da linha, como no Figma ("4-Amarela"). */
export const lineShort = (id: string) => (lineById.get(id)?.nome ?? `Linha ${id}`).replace(/^Linha\s+/, "");
/** Só a cor ("Amarela"), para a fileira de linhas das opções de rota (04.4). */
export const lineColorName = (id: string) => lineShort(id).replace(/^\d+-/, "");

/** "Linha 4-Amarela" ou "Linhas 4-Amarela e 9-Esmeralda". */
export function linesLabel(ids: string[]) {
  const names = ids.map(lineShort);
  if (names.length <= 1) return `Linha ${names[0] ?? ""}`;
  return `Linhas ${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** Botão redondo de 44 px (Figma: fechar, localização). */
export function RoundButton({
  label,
  onClick,
  children,
  buttonRef,
  expanded,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  buttonRef?: Ref<HTMLButtonElement>;
  expanded?: boolean;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      onClick={onClick}
      className="pointer-events-auto flex size-[44px] shrink-0 items-center justify-center rounded-full bg-surface text-ink active:scale-95"
      style={FLOAT_STYLE}
    >
      {children}
    </button>
  );
}

/** Campo "Buscar estação" (04.1): parece o campo, abre a busca. */
export function SearchField({ onClick, buttonRef }: { onClick: () => void; buttonRef?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      className="pointer-events-auto flex h-[52px] min-w-0 flex-1 items-center gap-1.5 bg-surface px-2 text-left"
      style={{ ...FLOAT_STYLE, borderRadius: 20 }}
    >
      <span className="text-ink">{FigmaIcons.search("size-icon-sm")}</span>
      <span className="truncate text-base text-fg-subtle">Buscar estação</span>
    </button>
  );
}

/** Chip de situação (04.1): só com alteração publicada por fonte de máquina; abre os avisos. */
export function AlertChip({ onClick }: { onClick: () => void }) {
  const ops = useOps();
  const alerts: LineStatus[] = ops.status === "ok" ? (ops.data.situacao?.linhas ?? []).filter(isAlert) : [];
  if (!alerts.length) return null;
  const first = alerts[0];
  return (
    <button
      type="button"
      onClick={onClick}
      className="pointer-events-auto flex h-[36px] max-w-full items-center gap-1 rounded-full bg-surface pl-1.5 pr-2 text-sm"
      style={FLOAT_STYLE}
      aria-label={`${first.texto} na ${lineById.get(first.linha)?.nome}${alerts.length > 1 ? ` e mais ${alerts.length - 1}` : ""}. Ver situação e avisos.`}
    >
      <StatusIcon kind="alerta" />
      <span className="shrink-0 text-fg-alert">{first.texto}</span>
      <span className="truncate text-fg-subtle">
        · Linha {lineShort(first.linha)}
        {alerts.length > 1 ? ` · +${alerts.length - 1}` : ""}
      </span>
    </button>
  );
}

/** Zoom (04.1): pílula vertical de 44 × 88 px. */
export function ZoomPill({ onZoom }: { onZoom: (d: number) => void }) {
  // 44 × 88 com a borda, como no Figma: os dois botões dividem a altura
  const btn = "flex w-full min-h-0 flex-1 items-center justify-center text-ink active:bg-ink/5";
  return (
    <div className="pointer-events-auto flex h-[88px] w-[44px] flex-col overflow-hidden rounded-full bg-surface" style={FLOAT_STYLE} role="group" aria-label="Zoom">
      <button type="button" aria-label="Aproximar" title="Aproximar" className={btn} onClick={() => onZoom(1)}>
        {FigmaIcons.plus("size-icon-sm")}
      </button>
      <button type="button" aria-label="Afastar" title="Afastar" className={btn} onClick={() => onZoom(-1)}>
        {FigmaIcons.minus("size-icon-sm")}
      </button>
    </div>
  );
}

/** Situação agora das linhas da estação, só com fonte (nunca suposta). */
function StationSituation({ linhas }: { linhas: string[] }) {
  const ops = useOps();
  const by = statusByLine(ops);
  const known = linhas.map((l) => by.get(l)).filter((s): s is LineStatus => Boolean(s));
  const alert = known.find(isAlert);
  if (alert) {
    return (
      <p className="flex items-center gap-1 text-sm">
        <StatusIcon kind="alerta" />
        <span className="text-fg-alert">{alert.texto}</span>
        <span className="text-fg-subtle">· Linha {lineShort(alert.linha)}</span>
      </p>
    );
  }
  if (known.length && known.every((s) => s.situacao === "normal")) {
    const rest = linhas.length - known.length;
    return (
      <p className="flex items-center gap-1 text-sm text-fg-subtle">
        <StatusIcon kind="normal" />
        <span>
          Normal
          {rest > 0 ? ` · ${known.length === 1 ? "Linha" : "Linhas"} ${known.map((s) => s.linha).join(", ")}; as outras sem leitura automática` : ""}
        </span>
      </p>
    );
  }
  return <p className="text-sm text-fg-subtle">{ops.status === "loading" ? "Consultando a situação…" : "Situação sem leitura automática agora"}</p>;
}

function InfoRow({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-1.5 text-sm text-ink">
      <span className="mt-0 shrink-0 text-fg-subtle">{icon}</span>
      <span className="min-w-0 pt-px">{children}</span>
    </li>
  );
}

/** Bloco de ação de 120 px (04.6): ícone em cima, rótulo embaixo. */
function ActionBlock({
  icon,
  label,
  onClick,
  primary = false,
  pressed,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  primary?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={`flex h-[120px] flex-col items-start justify-between p-2 text-left text-base active:scale-[0.98] ${
        primary ? "bg-primary text-white" : "bg-surface text-ink"
      }`}
      style={{ borderRadius: 24, border: primary ? "1px solid transparent" : "1px solid var(--hairline)" }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

/** 04.6 Estação selecionada: nome, linhas, situação, integração, acessibilidade, horário e ações. */
export function StationSheet({
  slug,
  onPickLine,
  onPickStation,
  onRoute,
  walk,
}: {
  slug: string;
  onPickLine: (id: string) => void;
  onPickStation: (slug: string) => void;
  onRoute: () => void;
  walk?: Nearby | null;
}) {
  const st = stationBySlug.get(slug)!;
  const favs = useFavorites();
  const fav = favs.includes(slug);
  const now = serviceTime(new Date());
  const hours = stationHoursToday(schedule, slug, st.linhas, now.tipo, (id) => `Linha ${id}`);
  const statuses = [...new Set(Object.values(st.statusPorLinha))].filter((s) => s !== "operando");
  const others = st.linhas.length > 1;
  return (
    <div className="flex flex-col gap-3 pt-0.5">
      <div className="flex flex-col gap-1.5">
        <div>
          <h2 className="text-xl font-semibold">{st.nome}</h2>
          {st.complemento && <p className="text-sm text-fg-subtle">{st.complemento}</p>}
        </div>
        <ul className="flex flex-wrap gap-[6px]" aria-label="Linhas">
          {st.linhas.map((l) => (
            <li key={l}>
              <button type="button" className="flex rounded-full" onClick={() => onPickLine(l)} aria-label={`Ver ${lineById.get(l)?.nome}`}>
                <LineBadge line={l} />
              </button>
            </li>
          ))}
        </ul>
        <StationSituation linhas={st.linhas} />
        {statuses.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {statuses.map((s) => (
              <StatusChip key={s} status={s} />
            ))}
          </div>
        )}
      </div>

      <ul className="flex flex-col gap-2" aria-label="Informações da estação">
        {(others || st.integracoes.length > 0) && (
          <InfoRow icon={FigmaIcons.swap("size-icon-sm")}>
            {others && <>Baldeação entre as {linesLabel(st.linhas)}</>}
            {others && st.integracoes.length > 0 && ". "}
            {st.integracoes.length > 0 && (
              <>
                Passagem para{" "}
                {st.integracoes.map((o, i) => (
                  <span key={o}>
                    {i > 0 && ", "}
                    <button type="button" className="font-semibold underline underline-offset-2" onClick={() => onPickStation(o)}>
                      {stationBySlug.get(o)?.nome}
                    </button>
                  </span>
                ))}
              </>
            )}
          </InfoRow>
        )}
        <InfoRow icon={FigmaIcons.accessibility("size-icon-sm")}>
          {st.acessivel === "sim"
            ? "Acessível, segundo o OpenStreetMap"
            : st.acessivel === "limitado"
              ? "Acessibilidade parcial, segundo o OpenStreetMap"
              : st.acessivel === "nao"
                ? "Sem acessibilidade, segundo o OpenStreetMap"
                : "Acessibilidade sem informação confirmada"}
        </InfoRow>
        <InfoRow icon={FigmaIcons.clock("size-icon-sm")}>
          {hours
            ? hours.fechada
              ? `Fechada hoje (${DAY_LABEL[now.tipo]})`
              : `Hoje (${DAY_LABEL[now.tipo]}): ${hours.texto}`
            : "Horário não verificado em fonte oficial"}
        </InfoRow>
        {walk && (
          <InfoRow icon={FigmaIcons.walk("size-icon-sm")}>
            {formatDistance(walk.distanciaM)} de você · cerca de {walk.minutos} min a pé
          </InfoRow>
        )}
      </ul>

      <div className="grid grid-cols-2 gap-1">
        <ActionBlock
          icon={<span className={fav ? "[&_path]:fill-current" : ""}>{FigmaIcons.star()}</span>}
          label={fav ? "Favorita" : "Favoritar"}
          pressed={fav}
          onClick={() => toggleFavorite(slug)}
        />
        <ActionBlock icon={FigmaIcons.navigation()} label="Rotas até aqui" onClick={onRoute} primary />
      </div>

      <section className="flex flex-col gap-1 border-t border-hairline pt-2">
        <h3 className="text-sm font-semibold text-fg-subtle">Estações vizinhas</h3>
        <ul className="flex flex-col">
          {neighborsOf(slug).map((n, i) => (
            <li key={`${n.linha}-${i}`} className="flex flex-wrap items-center gap-1 text-base">
              <LineBadge line={n.linha} size="sm" />
              {[n.anterior, n.proxima].filter(Boolean).map((s, j) => (
                <span key={s} className="flex items-center gap-1">
                  {j > 0 && (
                    <span aria-hidden className="text-fg-subtle">
                      ·
                    </span>
                  )}
                  <button type="button" className="inline-flex min-h-control items-center hover:underline" onClick={() => onPickStation(s!)}>
                    {stationBySlug.get(s!)?.nome}
                  </button>
                </span>
              ))}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Menu do círculo do canto (04.1 no site): marca, linhas, situação, ajustes e sobre. */
export function MenuList({
  brand,
  items,
}: {
  brand: ReactNode;
  items: { label: string; detail?: string; icon: ReactNode; onClick?: () => void; render?: (row: ReactNode) => ReactNode }[];
}) {
  return (
    <div className="flex flex-col gap-2 pt-0.5">
      {brand}
      <ul className="flex flex-col overflow-hidden" style={{ borderRadius: 24, border: "1px solid var(--hairline)" }}>
        {items.map((it) => {
          const row = (
            <span className="flex min-h-[56px] w-full items-center gap-1.5 px-2 text-left">
              <span className="flex size-icon shrink-0 items-center justify-center text-ink">{it.icon}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base">{it.label}</span>
                {it.detail && <span className="text-xs text-fg-subtle">{it.detail}</span>}
              </span>
              <span className="text-fg-subtle">{FigmaIcons.chevronRight("size-icon-sm")}</span>
            </span>
          );
          return (
            <li key={it.label} className="border-b border-hairline last:border-0">
              {it.render ? (
                it.render(row)
              ) : (
                <button type="button" className="block w-full active:bg-ink/5" onClick={it.onClick}>
                  {row}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
