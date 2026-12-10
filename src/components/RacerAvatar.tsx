import type { AccessoryType } from '../game/types.ts';

interface RacerAvatarProps {
  color: string;
  accessory: AccessoryType;
  size?: number;
}

export function RacerAvatar({ color, accessory, size = 34 }: RacerAvatarProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Shoulders */}
      <path
        d="M11 36 C13 28, 27 28, 29 36"
        stroke="#0F172A"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M11 36 C13 28, 27 28, 29 36"
        stroke={color}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Head */}
      <circle cx="20" cy="20" r="9.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.5" />
      {/* Eyes */}
      <circle cx="17.5" cy="19.5" r="1.6" fill="#0F172A" />
      <circle cx="23" cy="19.5" r="1.6" fill="#0F172A" />
      {/* Accessory */}
      {accessory === 'headband' && (
        <>
          <rect x="10.5" y="13.5" width="19" height="4" fill={color} stroke="#0F172A" strokeWidth="1.4" />
          <path d="M10.5 15 L4 12 M10.5 16.5 L5 18.5" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {accessory === 'propeller' && (
        <>
          <path d="M11 16 A9 9 0 0 1 29 16 Z" fill={color} stroke="#0F172A" strokeWidth="1.6" />
          <line x1="12" y1="6.5" x2="28" y2="6.5" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" />
          <circle cx="20" cy="6.5" r="2" fill="#0F172A" />
        </>
      )}
      {accessory === 'mohawk' && (
        <path
          d="M14 12 L16 4 L20 10 L23 3 L26 12 Z"
          fill={color}
          stroke="#0F172A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {accessory === 'crown' && (
        <path
          d="M13 12 L12 4 L17 8.5 L20 2.5 L23 8.5 L28 4 L27 12 Z"
          fill="#FACC15"
          stroke="#0F172A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {accessory === 'tophat' && (
        <>
          <rect x="9.5" y="10" width="21" height="3.2" fill="#1E293B" stroke="#0F172A" strokeWidth="1.4" />
          <rect x="13" y="2" width="14" height="8.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.4" />
          <rect x="13.5" y="7.2" width="13" height="2.4" fill={color} />
        </>
      )}
      {accessory === 'horns' && (
        <>
          <path
            d="M16 12 Q10 8 11.5 3 Q15 7 12.5 13 Z"
            fill="#F43F5E"
            stroke="#0F172A"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M24 12 Q30 8 28.5 3 Q25 7 27.5 13 Z"
            fill="#F43F5E"
            stroke="#0F172A"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </>
      )}
      {accessory === 'halo' && (
        <ellipse
          cx="20"
          cy="6"
          rx="8"
          ry="2.6"
          fill="none"
          stroke="#FACC15"
          strokeWidth="2.8"
        />
      )}
      {accessory === 'sunglasses' && (
        <>
          <rect x="12.5" y="16.5" width="6.5" height="4.8" rx="1.4" fill="#0F172A" />
          <rect x="21" y="16.5" width="6.5" height="4.8" rx="1.4" fill="#0F172A" />
          <line x1="19" y1="18.6" x2="21" y2="18.6" stroke="#0F172A" strokeWidth="1.8" />
          <line x1="14" y1="18" x2="16" y2="20" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
          <line x1="22.5" y1="18" x2="24.5" y2="20" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
