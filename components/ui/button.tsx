import type { ComponentProps } from "react";
import { ACCESSIBILITY_PATHS } from "./figma-paths";

// Botões. Toda área clicável tem no mínimo 48 × 48 px (token --spacing-control); o ícone de 24 px
// fica centralizado dentro dela. Estados: hover, foco visível (global), pressionado, desativado e
// carregando (aria-busy + indicador, sem mudar a largura).

const VARIANTS = {
  primary: "bg-ink text-bg hover:opacity-85 active:opacity-75",
  secondary: "bg-surface text-ink border border-rule-strong hover:bg-bg active:bg-rule",
  ghost: "text-ink underline-offset-4 hover:underline active:opacity-70",
} as const;

const SIZES = {
  md: "h-control px-3 text-base",
  lg: "h-control-lg px-4 text-base",
} as const;

type Props = ComponentProps<"button"> & {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  loading?: boolean;
};

export function Spinner({ className = "size-icon-sm" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`motion-safe:animate-spin ${className}`} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Button({ variant = "primary", size = "md", loading = false, className = "", style, children, disabled, ...rest }: Props) {
  return (
    <button
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={`inline-flex min-w-control items-center justify-center gap-1 font-semibold transition-[opacity,background-color] duration-(--duration-fast) ease-standard disabled:cursor-not-allowed disabled:opacity-40 ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
      style={{ borderRadius: "var(--radius-control)", ...style }}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

type IconButtonProps = ComponentProps<"button"> & {
  label: string;
  /** "floating": círculo com sombra (sobre o mapa). "plain": só o ícone, mesma área de toque. */
  variant?: "floating" | "plain";
};

/** Botão só com ícone: 48 × 48 px de área, ícone de 24 px, nome acessível obrigatório. */
export function IconButton({ label, variant = "floating", className = "", style, children, ...rest }: IconButtonProps) {
  const floating = variant === "floating";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-control shrink-0 items-center justify-center text-ink transition-[transform,background-color] duration-(--duration-fast) ease-standard active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
        floating ? "bg-surface hover:-translate-y-px" : "hover:bg-ink/5"
      } ${className}`}
      style={{
        borderRadius: "var(--radius-control)",
        ...(floating ? { boxShadow: "var(--shadow-card)", border: "1px solid var(--card-border)" } : {}),
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

/**
 * Ícone do Figma ("Ícone/*", 24 × 24, traço 1,5, pontas redondas): os mesmos caminhos do arquivo,
 * só com a cor trocada por currentColor. O tamanho vem da classe (24 ou 20 px).
 */
function FigmaIcon({ d, className = "size-icon", weight = 1.5 }: { d: string[]; className?: string; weight?: number }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      {d.map((p) => (
        <path key={p} d={p} stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

/**
 * "Ícone/navigation" (Figma 12:172) após o ajuste de 22/12/2026: desenho em 22/24 e traço 1,3 — o triângulo
 * fechado pesava mais que os outros ícones de 1,5.
 */
const NAVIGATION = ["M3.75 11.08L21.17 2.83L12.92 20.25L11.08 12.92L3.75 11.08Z"];

/** Ícones do Figma usados no mapa do celular (mesmos nomes do arquivo). */
export const FigmaIcons = {
  navigation: (c?: string) => <FigmaIcon className={c} d={NAVIGATION} weight={1.3} />,
  x: (c?: string) => <FigmaIcon className={c} d={["M18 6L6 18", "M6 6L18 18"]} />,
  search: (c?: string) => <FigmaIcon className={c} d={["M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z", "M21.0002 21L16.7002 16.7"]} />,
  menu: (c?: string) => <FigmaIcon className={c} d={["M4 6H20", "M4 12H20", "M4 18H20"]} />,
  plus: (c?: string) => <FigmaIcon className={c} d={["M5 12H19", "M12 5V19"]} />,
  minus: (c?: string) => <FigmaIcon className={c} d={["M5 12H19"]} />,
  locate: (c?: string) => (
    <FigmaIcon
      className={c}
      d={[
        "M2 12H5", "M19 12H22", "M12 2V5", "M12 19V22",
        "M19 12C19 15.866 15.866 19 12 19C8.13401 19 5 15.866 5 12C5 8.13401 8.13401 5 12 5C15.866 5 19 8.13401 19 12Z",
        "M15 12C15 13.6569 13.6569 15 12 15C10.3431 15 9 13.6569 9 12C9 10.3431 10.3431 9 12 9C13.6569 9 15 10.3431 15 12Z",
      ]}
    />
  ),
  mapPin: (c?: string) => (
    <FigmaIcon
      className={c}
      d={[
        "M20 10C20 15 14.5 20.2 12.6 21.8C12.4269 21.9298 12.2164 22 12 22C11.7836 22 11.5731 21.9298 11.4 21.8C9.5 20.2 4 15 4 10C4 7.87827 4.84285 5.84344 6.34315 4.34315C7.84344 2.84285 9.87827 2 12 2C14.1217 2 16.1566 2.84285 17.6569 4.34315C19.1571 5.84344 20 7.87827 20 10Z",
        "M15 10C15 11.6569 13.6569 13 12 13C10.3431 13 9 11.6569 9 10C9 8.34315 10.3431 7 12 7C13.6569 7 15 8.34315 15 10Z",
      ]}
    />
  ),
  chevronRight: (c?: string) => <FigmaIcon className={c} d={["M9 18L15 12L9 6"]} />,
  arrowRight: (c?: string) => <FigmaIcon className={c} d={["M5 12H19", "M12 5L19 12L12 19"]} />,
  walk: (c?: string) => (
    <FigmaIcon
      className={c}
      d={[
        "M3.99967 16V13.62C3.99967 11.5 2.96967 10.5 2.99967 8C3.02967 5.28 4.48967 2 7.49967 2C9.36967 2 9.99967 3.8 9.99967 5.5C9.99967 8.61 7.99967 11.16 7.99967 14.18V16C7.99967 16.5304 7.78895 17.0391 7.41388 17.4142C7.03881 17.7893 6.5301 18 5.99967 18C5.46923 18 4.96053 17.7893 4.58545 17.4142C4.21038 17.0391 3.99967 16.5304 3.99967 16Z",
        "M20 20V17.62C20 15.5 21.03 14.5 21 12C20.97 9.28 19.51 6 16.5 6C14.63 6 14 7.8 14 9.5C14 12.61 16 15.16 16 18.18V20C16 20.5304 16.2107 21.0391 16.5858 21.4142C16.9609 21.7893 17.4696 22 18 22C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20Z",
        "M16 17H20", "M4 13H8",
      ]}
    />
  ),
  swap: (c?: string) => <FigmaIcon className={c} d={["M21 16L17 20L13 16", "M17 20V4", "M3 8L7 4L11 8", "M7 4V20"]} />,
  elevator: (c?: string) => (
    <FigmaIcon
      className={c}
      d={["M6 2H18C19.1046 2 20 2.89543 20 4V20C20 21.1046 19.1046 22 18 22H6C4.89543 22 4 21.1046 4 20V4C4 2.89543 4.89543 2 6 2Z", "M9 8L12 5L15 8", "M9 16L12 19L15 16"]}
    />
  ),
  clock: (c?: string) => (
    <FigmaIcon
      className={c}
      d={["M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z", "M12 6V12L16 14"]}
    />
  ),
  /** "Ícone/accessibility" (nó 12:227): o símbolo de acessibilidade do app, no mapa e nos painéis. */
  accessibility: (c?: string) => <FigmaIcon className={c} d={[...ACCESSIBILITY_PATHS]} />,
  star: (c?: string) => <FigmaIcon className={c} d={["M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"]} />,
};

/** "status/normal" e "status/lentidao" do Figma (14 px). */
export function StatusIcon({ kind }: { kind: "normal" | "alerta" }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden className="shrink-0">
      <circle cx="7" cy="7" r="7" fill={kind === "normal" ? "#16884A" : "var(--alert)"} />
      {kind === "normal" ? (
        <path d="M4.7832 7.17496L6.29987 8.69163L9.21654 5.54163" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M7 4.375V7.29167M7 9.44995H7.00583" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

/** Ícones de 24 px usados nos controles. */
export const Icons = {
  close: (
    <svg viewBox="0 0 24 24" className="size-icon-sm" aria-hidden>
      <path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
  back: (
    <svg viewBox="0 0 24 24" className="size-icon" aria-hidden>
      <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 24 24" className="size-icon" aria-hidden>
      <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M15.5 15.5L21 21" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
  /** Rotas: "Ícone/navigation" do Figma (nó 12:172), traço 1,5 — em todo lugar que leva a rotas. */
  route: <FigmaIcon d={NAVIGATION} weight={1.3} />,
  swap: (
    <svg viewBox="0 0 24 24" className="size-icon" aria-hidden>
      <path d="M8 4v15M8 4L4 8M8 4l4 4M16 20V5M16 20l-4-4M16 20l4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  mic: (
    <svg viewBox="0 0 24 24" className="size-icon" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  walk: (
    <svg viewBox="0 0 24 24" className="size-icon-sm" aria-hidden>
      <circle cx="13" cy="4" r="2" fill="currentColor" />
      <path d="M10 21l2-6 3 3v3M12 15l-1-5 4 1 2 3M11 10l-3 2-1 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  pin: (
    <svg viewBox="0 0 24 24" className="size-icon-sm" aria-hidden>
      <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="10" r="2.3" fill="currentColor" />
    </svg>
  ),
  street: (
    <svg viewBox="0 0 24 24" className="size-icon-sm" aria-hidden>
      <path d="M8 3L5 21M16 3l3 18M12 4v3M12 10.5v3M12 17v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  gps: (
    <svg viewBox="0 0 24 24" className="size-icon-sm" aria-hidden>
      <path d="M21 3L3 10.5l7.5 3 3 7.5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),
  train: (
    <svg viewBox="0 0 24 24" className="size-icon-sm" aria-hidden>
      <rect x="5" y="3" width="14" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M5 11h14M8 21l2-4M16 21l-2-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="9" cy="14" r="1" fill="currentColor" />
      <circle cx="15" cy="14" r="1" fill="currentColor" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" className="size-icon" aria-hidden>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="7" r="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="8" cy="17" r="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  ),
};
