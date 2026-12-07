// One inline icon set: 1.7 stroke, 24 grid, currentColor. No icon font, no CDN.
const P = {
  home: 'M4 11 12 4l8 7v9a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9Z',
  log: 'M4 7h16M4 12h16M4 17h10',
  menu: 'M4 6h16M4 12h11M4 18h16',
  chart: 'M4 19V5M4 19h16M8 15l4-5 3 3 4-6',
  pond: 'M3 9.5c1.8 0 1.8 1.8 3.6 1.8S8.4 9.5 10.2 9.5s1.8 1.8 3.6 1.8 1.8-1.8 3.6-1.8 1.8 1.8 3.6 1.8M3 15c1.8 0 1.8 1.8 3.6 1.8S8.4 15 10.2 15s1.8 1.8 3.6 1.8 1.8-1.8 3.6-1.8 1.8 1.8 3.6 1.8',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 21a2 2 0 0 1-3.4 0',
  back: 'M15 6l-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  share: 'M12 16V4M8 8l4-4 4 4M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5',
  download: 'M12 4v11M8 11l4 4 4-4M5 20h14',
  cal: 'M3 9h18M8 3v4M16 3v4M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  alert: 'M12 4 3 19h18L12 4ZM12 10v4M12 16.5v.5',
  sack: 'M7 8h10l1.5 12h-13L7 8ZM9 8a3 3 0 0 1 6 0',
  receipt: 'M5 3h14v18l-7-4-7 4V3ZM9 8h6M9 12h6',
  scale: 'M12 3v4M7 21V9h10v12M10 13h4M5 21h14',
  fish: 'M3.2 12c2.5-3.3 5.2-5 8.1-5 3.3 0 6.1 2.1 8.1 5-2 2.9-4.8 5-8.1 5-2.9 0-5.6-1.7-8.1-5ZM19.4 12l2.4-3v6l-2.4-3ZM8.4 11.4h.01',
  eye: 'M3 12s3.5-5 9-5 9 5 9 5-3.5 5-9 5-9-5-9-5ZM12 12h.01',
  dot: 'M12 12h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 21c1.5-3.5 4-5 7-5s5.5 1.5 7 5',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.4-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 1 1 0 4Z',
  x: 'M6 6l12 12M18 6 6 18',
  check: 'M4 12.5 9 18 20 6',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 7 19ZM17 19a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 17 19Z',
  handshake: 'M8 12l2.5 2.5a2 2 0 0 0 2.8 0L17 11M4 10l4-4 4 3 4-3 4 4-3 3M4 10l3 3M20 10l-3 3',
}

export default function Icon({ name, size = 20, className = '', stroke = 1.7 }) {
  const d = P[name] || P.dot
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
