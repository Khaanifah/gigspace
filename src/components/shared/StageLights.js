/**
 * Sinar lampu panggung yang mengayun pelan di latar gelap.
 *
 * Cara pakai: taruh <StageLights /> di dalam banner gelap (yang punya
 * `relative` dan `overflow-hidden`), SETELAH gambar/overlay dan SEBELUM judul.
 * Animasinya didefinisikan di globals.css (kelas .stage-beam).
 *
 * Murni dekorasi: tidak ada data, tidak ada API, tidak mengganggu klik.
 */
const BEAMS = [
  // x = posisi titik sinar (% dari kiri), sudut ayunan dalam derajat,
  // duration = lama sekali ayun (detik), delay negatif = mulai di tengah siklus
  { x: 10, color: '#FF2E9A', opacity: 0.6, from: -16, to: 12, duration: 18, delay: 0 },
  { x: 38, color: '#5D00FF', opacity: 0.85, from: -10, to: 20, duration: 22, delay: -7 },
  { x: 66, color: '#CFFF04', opacity: 0.28, from: 14, to: -12, duration: 26, delay: -15 },
  { x: 90, color: '#FF2E9A', opacity: 0.55, from: 12, to: -18, duration: 24, delay: -11 },
];

export default function StageLights() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden mix-blend-screen"
    >
      {BEAMS.map((beam) => (
        <div
          key={beam.x}
          className="stage-beam absolute top-[-4%] h-[135%] w-[45%]"
          style={{
            left: `${beam.x}%`,
            marginLeft: '-22.5%',
            opacity: beam.opacity,
            '--beam-color': beam.color,
            '--sweep-from': `${beam.from}deg`,
            '--sweep-to': `${beam.to}deg`,
            '--sweep-duration': `${beam.duration}s`,
            '--sweep-delay': `${beam.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
