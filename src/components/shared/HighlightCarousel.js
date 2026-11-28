'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const AUTOPLAY_MS = 6000;

function formatRupiah(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  })
    .format(amount || 0)
    .replace('IDR', 'Rp');
}

/**
 * Banner besar yang menyorot beberapa konser (berganti otomatis).
 * Murni tampilan: datanya dikirim dari page.js lewat prop `gigs`,
 * yaitu data /api/home yang sudah ada. Tidak memanggil API sendiri.
 */
export default function HighlightCarousel({ gigs = [] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState(null);

  const count = gigs.length;
  const active = count > 0 ? index % count : 0;

  const goTo = (next) => setIndex(((next % count) + count) % count);

  // Geser otomatis. Berhenti saat di-hover/fokus, atau kalau pengguna
  // mengaktifkan "reduce motion". Timer diulang saat slide berganti.
  useEffect(() => {
    if (count < 2 || paused) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % count);
    }, AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [count, paused, index]);

  if (count === 0) return null;

  const handleTouchEnd = (e) => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 50) goTo(active + (dx < 0 ? 1 : -1));
    setTouchStartX(null);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Konser pilihan"
      className="relative overflow-hidden rounded-3xl bg-[#1C1C1C] text-white"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
      onTouchEnd={handleTouchEnd}
    >
      {/* Cahaya warna di latar */}
      <div className="pointer-events-none absolute -top-24 -left-16 h-72 w-72 rounded-full bg-[#5D00FF]/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-10 h-72 w-72 rounded-full bg-[#FF2E9A]/30 blur-3xl" />

      {/* Deretan slide */}
      <div
        className="relative flex transition-transform duration-500 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(-${active * 100}%)` }}
      >
        {gigs.map((gig, i) => {
          const isActive = i === active;
          const hasPrice = Number(gig.price) > 0;

          return (
            <article
              key={`highlight-${gig.id}`}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} dari ${count}`}
              aria-hidden={!isActive}
              className="grid min-w-full items-center gap-6 p-5 sm:p-8 md:grid-cols-[1.1fr_1fr] md:gap-10 md:p-10"
            >
              {/* Teks */}
              <div className="order-2 min-w-0 space-y-4 md:order-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#CFFF04] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#1C1C1C]">
                    Spotlight
                  </span>
                  {gig.genre && (
                    <span className="rounded-full border border-white/30 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-white/80">
                      {gig.genre}
                    </span>
                  )}
                </div>

                <h2 className="font-bebas text-4xl uppercase leading-[0.95] tracking-wide sm:text-5xl md:text-6xl line-clamp-3">
                  {gig.title}
                </h2>

                <div className="space-y-1 text-sm text-white/80">
                  <p className="font-bold text-[#CFFF04]">
                    {[gig.dateLabel, gig.timeLabel].filter(Boolean).join(' • ')}
                  </p>
                  <p>{gig.location}</p>
                  {gig.organizer && (
                    <p className="text-white/60">Oleh {gig.organizer}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <Link
                    href={`/events/${gig.id}`}
                    tabIndex={isActive ? 0 : -1}
                    className="rounded-full bg-[#FF2E9A] px-6 py-3 text-sm font-extrabold text-white transition hover:bg-pink-500"
                  >
                    Lihat Detail
                  </Link>
                  {hasPrice && (
                    <p className="text-sm text-white/70">
                      Mulai dari{' '}
                      <span className="font-black text-white">
                        {formatRupiah(gig.price)}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {/* Poster */}
              <div className="order-1 md:order-2">
                <div className="h-52 overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl sm:h-64 md:h-80 md:rotate-2 md:transition-transform md:duration-300 md:hover:rotate-0">
                  {gig.image ? (
                    <img
                      src={gig.image}
                      alt={gig.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#5D00FF] to-[#FF2E9A] font-bebas text-3xl tracking-widest">
                      GIGSPACE
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Kontrol: titik di kiri, panah di kanan */}
      {count > 1 && (
        <div className="relative flex items-center justify-between px-5 pb-5 sm:px-8 md:px-10">
          <div className="flex items-center gap-2">
            {gigs.map((gig, i) => (
              <button
                key={`dot-${gig.id}`}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Tampilkan slide ${i + 1}`}
                aria-current={i === active}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === active ? 'w-8 bg-[#CFFF04]' : 'w-2 bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => goTo(active - 1)}
              aria-label="Slide sebelumnya"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 text-lg font-bold transition hover:border-[#CFFF04] hover:text-[#CFFF04] cursor-pointer"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => goTo(active + 1)}
              aria-label="Slide berikutnya"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 text-lg font-bold transition hover:border-[#CFFF04] hover:text-[#CFFF04] cursor-pointer"
            >
              ›
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
