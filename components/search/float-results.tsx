"use client";

// Linhas do cartão de resultados do celular (Figma 04.2 Buscar estação, 85:3512): espaço de 48 px
// à esquerda com os ícones das linhas (22 px) ou o círculo de lugar (40 px, #F5F5F7, pin de 20 px);
// nome com o trecho digitado em semibold; linha de baixo em 12 px semibold, cinza.

import type { ReactNode } from "react";
import { FigmaIcons, Spinner } from "@/components/ui/button";
import { LineBadge } from "@/components/ui/line-badge";
import { stationBySlug } from "@/components/map/network";
import { linesLabel } from "@/components/map/mobile-ui";
import { formatDistance, nearestStations } from "@/components/geo/nearest";
import { MIN_GEOCODE_CHARS } from "@/lib/geo/search";
import type { Option, SearchState } from "./place-search";

const fold = (c: string) => c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Destaca a parte do nome que bate com o que foi digitado (sem acento, sem caixa). */
export function Highlight({ text, q }: { text: string; q: string }) {
  const needle = fold(q.trim());
  if (!needle) return <>{text}</>;
  const folded = [...text].map(fold);
  const flat = folded.join("");
  const at = flat.indexOf(needle);
  if (at < 0) return <>{text}</>;
  // Converte a posição no texto dobrado de volta para os caracteres originais.
  let pos = 0;
  let start = -1;
  let end = -1;
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    if (start < 0 && pos >= at) start = i;
    pos += folded[i].length;
    if (start >= 0 && pos >= at + needle.length) {
      end = i + 1;
      break;
    }
  }
  if (start < 0 || end < 0) return <>{text}</>;
  return (
    <>
      {chars.slice(0, start).join("")}
      <strong className="font-semibold">{chars.slice(start, end).join("")}</strong>
      {chars.slice(end).join("")}
    </>
  );
}

export function LeadStation({ slug }: { slug: string }) {
  const st = stationBySlug.get(slug);
  return (
    <span className="flex w-[48px] shrink-0 flex-wrap items-center gap-[4px]">
      {st?.linhas.slice(0, 4).map((l) => (
        <LineBadge key={l} line={l} size="xs" />
      ))}
    </span>
  );
}

export function LeadIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex w-[48px] shrink-0">
      <span className="flex size-[40px] items-center justify-center rounded-full bg-chip text-ink">{children}</span>
    </span>
  );
}

/** Linha do cartão: lead de 48 px + nome (16) + detalhe (12, semibold, cinza). */
export function FloatRow({
  lead,
  title,
  detail,
  onClick,
  trailing,
}: {
  lead: ReactNode;
  title: ReactNode;
  detail?: string;
  onClick: () => void;
  trailing?: ReactNode;
}) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex min-h-[56px] w-full items-center gap-1.5 py-1 text-left">
        {lead}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base">{title}</span>
          {detail && <span className="truncate text-xs font-semibold text-fg-subtle">{detail}</span>}
        </span>
        {trailing}
      </button>
    </li>
  );
}

/** Detalhe de um lugar: distância da estação mais perto (até 1 km) ou o endereço. */
function placeDetail(o: Extract<Option, { type: "place" }>) {
  const n = nearestStations(o.place.lngLat, 1)[0];
  if (n && n.distanciaM <= 1000) return `${formatDistance(n.distanciaM)} da estação ${stationBySlug.get(n.slug)?.nome}`;
  return o.place.detalhe;
}

export function FloatResults({
  listId,
  state,
  options,
  active,
  onPick,
  onHover,
}: {
  listId: string;
  state: SearchState;
  options: Option[];
  active: number;
  onPick: (o: Option) => void;
  onHover: (i: number) => void;
}) {
  const q = state.q;
  const count = options.length;
  return (
    <div className="flex flex-col">
      <ul id={listId} role="listbox" aria-label="Resultados" className="flex flex-col">
        {options.map((o, i) => {
          if (o.type === "gps") return null;
          const st = o.type === "station" ? stationBySlug.get(o.slug) : null;
          const name = st ? st.nome : o.type === "place" ? o.place.nome : "";
          const detail = st ? linesLabel(st.linhas) : o.type === "place" ? placeDetail(o) : "";
          return (
            <li
              key={o.type === "station" ? `s-${o.slug}` : `p-${o.place.id}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              aria-label={`${st ? "Estação" : "Lugar"}: ${name}${detail ? `, ${detail}` : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(o)}
              onMouseEnter={() => onHover(i)}
              className="-mx-1 flex min-h-[56px] cursor-pointer items-center gap-1.5 px-1 py-1 aria-selected:bg-ink/5"
              style={{ borderRadius: 12 }}
            >
              {o.type === "station" ? <LeadStation slug={o.slug} /> : <LeadIcon>{FigmaIcons.mapPin("size-icon-sm")}</LeadIcon>}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-base">
                  <Highlight text={name} q={q} />
                </span>
                {detail && <span className="truncate text-xs font-semibold text-fg-subtle">{detail}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {state.loading && (
        <p className="flex items-center gap-1 py-1 text-sm text-fg-subtle">
          <Spinner /> Buscando endereços e lugares…
        </p>
      )}
      {state.erro && (
        <p className="py-1 text-sm text-fg-warning">
          {state.erro === "tempo" ? "A busca de endereços demorou demais." : "A busca de endereços está indisponível agora."} As estações
          continuam funcionando.
        </p>
      )}
      {q.trim().length >= 2 && !state.loading && !state.erro && count === 0 && (
        <p className="py-1 text-sm text-fg-subtle">
          {q.trim().length < MIN_GEOCODE_CHARS
            ? "Continue digitando para buscar endereços."
            : `Nada encontrado para “${q.trim()}”. Tente uma estação (“Paraíso”), um lugar (“MASP”), uma rua com número ou um CEP.`}
        </p>
      )}
      {state.lugares.length > 0 && (
        <p className="pt-0.5 text-xs text-fg-subtle">
          <a className="underline" href="https://photon.komoot.io">
            Photon
          </a>{" "}
          ·{" "}
          <a className="underline" href="https://www.openstreetmap.org/copyright">
            © OpenStreetMap contributors
          </a>
        </p>
      )}
    </div>
  );
}
