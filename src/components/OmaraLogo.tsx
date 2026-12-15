import React from 'react';

interface OmaraLogoProps {
  size?: number;
  mode?: 'default' | 'private';
  className?: string;
}

/**
 * Omara's signature curled Pangolin mark in authentic earthy pangolin tones:
 * deep bark-umber shield, layered chestnut-bronze keratin scales, and warm sandy-cream head.
 */
export default function OmaraLogo({
  size = 32,
  mode = 'default',
  className = '',
}: OmaraLogoProps) {
  const isPrivate = mode === 'private';

  const bg = isPrivate ? '#231F1D' : '#3B2D23';
  const rim = isPrivate ? '#B39B84' : '#D9A871';
  const scale1 = isPrivate ? '#786657' : '#A66D3B';
  const scale2 = isPrivate ? '#917C6B' : '#C99259';
  const scale3 = isPrivate ? '#A8917D' : '#DDA972';
  const scale4 = isPrivate ? '#8B7665' : '#C28950';
  const scale5 = isPrivate ? '#7F6C5C' : '#B27842';
  const head = isPrivate ? '#D9C9B8' : '#F0DFC6';
  const snout = isPrivate ? '#C9B7A4' : '#E6CFAF';
  const eye = '#2A1D14';
  const ear = isPrivate ? '#5E4E42' : '#8F5E34';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Rounded earthy bark-umber badge */}
      <rect width="64" height="64" rx="18" fill={bg} />
      <rect
        x="1.75"
        y="1.75"
        width="60.5"
        height="60.5"
        rx="16.25"
        stroke={rim}
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />

      {/* Overlapping natural Pangolin dorsal scales curving into a protective spiral */}
      <path
        d="M18.5 41.5C15.5 37.2 15.2 31.2 17.8 26.2L24.5 30.8C22.9 33.8 23.1 37.4 25.1 39.8L18.5 41.5Z"
        fill={scale1}
      />
      <path
        d="M16.5 27.5C18.5 20.6 24.4 15.4 31.6 14.3L32.8 22.3C28.4 23 24.9 26.2 23.7 30.4L16.5 27.5Z"
        fill={scale2}
      />
      <path
        d="M30.2 14.2C37.6 13.8 44.5 17.5 48.2 23.8L41.2 27.8C39 24.1 34.9 21.9 30.6 22.2L30.2 14.2Z"
        fill={scale3}
      />
      <path
        d="M47.6 22.4C50.9 28.8 50.2 36.7 45.7 42.4L39.5 37.3C42.2 33.9 42.6 29.2 40.6 25.5L47.6 22.4Z"
        fill={scale4}
      />
      <path
        d="M46.4 41.4C41.8 47.4 34 50.4 26.5 48.9C22.4 48.1 19 45.7 16.9 42.5L23.5 38.2C24.8 40.2 26.8 41.6 29.2 42.1C33.8 43 38.5 41.2 41.2 37.6L46.4 41.4Z"
        fill={scale5}
      />

      {/* Warm sandy-cream curled head & gently tucked snout */}
      <path
        d="M25.6 33.6C25.6 28.6 29.6 24.7 34.6 24.7C38.4 24.7 41.4 27.2 42.1 30.6C42.7 33.8 40.6 37.2 37.2 38.2C34.4 39 31.4 38.1 28.5 36.9C26.7 36.2 25.6 35.1 25.6 33.6Z"
        fill={head}
      />
      <path
        d="M29.8 36.2L22.8 36.6C24.4 33.4 26.8 31.8 30.2 31.6L29.8 36.2Z"
        fill={snout}
      />
      {/* Calm dark-brown eye & subtle ear curve */}
      <circle cx="31.5" cy="31.4" r="1.75" fill={eye} />
      <path
        d="M35.4 27.4C37.1 27.6 38.5 28.9 38.7 30.6"
        stroke={ear}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
