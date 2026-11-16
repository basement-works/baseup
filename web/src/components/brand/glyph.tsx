/*
  Logo Baseup di blok gelap sidebar.
  Agar tepi tetap halus di ukuran kecil:
  - lebar mark selalu bilangan bulat (skala = lebar / 152), jadi sisi tegak irisan
    jatuh tepat di kolom piksel 0 dan `width`;
  - posisi kiri/atas di dalam blok dibulatkan ke piksel utuh;
  - lengkung digambar dengan geometricPrecision (antialias halus).
  Saat hover, tutup terangkat tepat 2px.
*/

const CAP = "M52 58A76 26 0 1 1 204 58A76 26 0 1 1 52 58Z"
const SLICE_1 = "M52 86A76 26 0 0 0 204 86V136A76 26 0 0 1 52 136Z"
const SLICE_2 = "M52 148A76 26 0 0 0 204 148V198A76 26 0 0 1 52 198Z"

export const TILE = "#1d1f23"

export function LogoMark({ width = 24, box = 64, hot = false }: { width?: number; box?: number; hot?: boolean }) {
  const scale = width / 152
  const height = Math.ceil(192 * scale)
  const left = Math.round((box - width) / 2)
  const top = Math.floor((box - height) / 2)
  return (
    <svg
      width={width}
      height={height}
      viewBox="52 32 152 192"
      preserveAspectRatio="xMidYMin meet"
      aria-hidden
      shapeRendering="geometricPrecision"
      className="absolute block"
      style={{ left, top }}
    >
      <path d={SLICE_2} fill="#eceae6" />
      <path d={SLICE_1} fill="#eceae6" />
      <path
        d={CAP}
        fill="#ff4500"
        style={{
          transform: hot ? `translateY(${-2 / scale}px)` : "none",
          transition: "transform .45s cubic-bezier(.16,1,.3,1)",
        }}
      />
    </svg>
  )
}
