import Link from 'next/link';

/**
 * Banner ajakan ke halaman /discover untuk bagian bawah homepage.
 * Isinya statis: tidak memanggil API dan tidak butuh prop.
 */
export default function DiscoverBanner() {
  return (
    <section className="relative overflow-hidden rounded-md bg-[#FF2E9A] px-6 py-10 text-white sm:px-10 sm:py-14 md:px-14">
      {/* Hiasan latar: tulisan besar transparan */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 -bottom-6 select-none font-bebas text-[140px] leading-none tracking-widest text-white/10 sm:text-[200px] md:text-[260px]"
      >
        GIGS
      </span>

      <div className="relative flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between md:gap-10">
        <div className="max-w-xl space-y-3">
          <h2 className="font-bebas text-4xl uppercase leading-none tracking-wide sm:text-5xl md:text-6xl">
            Still looking for your vibe?
          </h2>
          <p className="text-base font-bold text-white sm:text-lg">
            Indie, rock, classic: every gig is just a click away.
          </p>
        </div>

        <Link
          href="/discover"
          className="inline-flex shrink-0 items-center gap-2 rounded-md bg-[#1C1C1C] px-8 py-4 text-sm font-extrabold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-black motion-reduce:transition-none"
        >
          Explore All Gigs
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
