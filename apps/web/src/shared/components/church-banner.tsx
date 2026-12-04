import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';

interface ChurchBannerProps {
  church: ListActiveChurchOptions200ChurchesItem;
}

/**
 * A strip in the Church's own colour: its accent when it has one, else a soft
 * blur of its logo, else the house blue. Decorative: the name says who it is.
 */
export function ChurchBanner({ church }: ChurchBannerProps) {
  const accent = church.accentColor ?? null;
  const logoUrl = church.logoUrl ?? null;

  return (
    <span
      aria-hidden="true"
      className="relative block h-24 shrink-0 overflow-hidden"
    >
      {/* Retuned per theme: the light glow would read as haze on a dark card,
          and the house blue needs more of itself to stay a colour there. */}
      <span
        className="absolute inset-0 transition-transform duration-700 ease-out [--banner-glow:rgb(255_255_255/0.28)] [--banner-soft:14%] [--banner-strong:34%] group-hover:scale-105 motion-reduce:transition-none dark:[--banner-glow:rgb(255_255_255/0.06)] dark:[--banner-soft:22%] dark:[--banner-strong:46%]"
        style={{
          background: `radial-gradient(120% 140% at 0% 0%, var(--banner-glow), transparent 55%), linear-gradient(135deg, color-mix(in oklch, ${accent ?? 'var(--primary)'} ${accent ? '72%' : 'var(--banner-strong)'}, var(--card)), color-mix(in oklch, ${accent ?? 'var(--primary)'} ${accent ? '38%' : 'var(--banner-soft)'}, var(--card)))`,
        }}
      />
      {!accent && logoUrl ? (
        <span
          className="absolute inset-[-30%] bg-center bg-cover opacity-45 blur-2xl saturate-150"
          style={{ backgroundImage: `url("${encodeURI(logoUrl)}")` }}
        />
      ) : null}
    </span>
  );
}
