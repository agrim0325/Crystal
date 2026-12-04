interface CrystalLogoProps {
  size?: number;
  className?: string;
}

export default function CrystalLogo({ size = 20, className = '' }: CrystalLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="crystal-grad1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style={{ stopColor: '#38bdf8', stopOpacity: 1 }} />
          <stop offset="50%" style={{ stopColor: '#6366f1', stopOpacity: 1 }} />
          <stop offset="100%" style={{ stopColor: '#a855f7', stopOpacity: 1 }} />
        </linearGradient>
        <linearGradient id="crystal-grad2" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" style={{ stopColor: '#1e1b4b', stopOpacity: 0.9 }} />
          <stop offset="100%" style={{ stopColor: '#312e81', stopOpacity: 0.9 }} />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="128" fill="url(#crystal-grad2)" />
      <polygon points="256,64 384,180 256,448 128,180" fill="url(#crystal-grad1)" opacity="0.85" />
      <polygon points="256,64 384,180 256,220" fill="#93c5fd" opacity="0.7" />
      <polygon points="256,64 128,180 256,220" fill="#60a5fa" opacity="0.9" />
      <polygon points="128,180 256,220 256,448" fill="#4f46e5" opacity="0.8" />
      <polygon points="384,180 256,220 256,448" fill="#7c3aed" opacity="0.75" />
      <circle cx="256" cy="220" r="16" fill="#ffffff" opacity="0.9" />
    </svg>
  );
}
