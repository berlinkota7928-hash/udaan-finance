import React from 'react';

interface UdaanBlueLogoProps {
  tagline?: string;
  compact?: boolean;
}

/**
 * Vector SVG emblem & wordmark for the Udaan Finance® dark-navy header,
 * faithfully matching the official flying-bird U logo natively on a blue background.
 */
export const UdaanBlueLogo: React.FC<UdaanBlueLogoProps> = ({
  tagline = 'Loans for a Better Tomorrow',
  compact = false,
}) => {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
      {/* Custom Vector U + Soaring Golden Bird Emblem */}
      <svg
        viewBox="0 0 88 84"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`${compact ? 'w-8 h-8 sm:w-10 sm:h-10' : 'w-10 h-10 sm:w-11 sm:h-11'} shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]`}
      >
        <defs>
          <linearGradient id="udaanLeftStem" x1="16" y1="22" x2="48" y2="76" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#93C5FD" />
          </linearGradient>
          <linearGradient id="udaanGoldMain" x1="14" y1="76" x2="74" y2="6" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="50%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#FDE047" />
          </linearGradient>
          <linearGradient id="udaanGoldAccent" x1="20" y1="66" x2="72" y2="12" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D97706" />
            <stop offset="55%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#FEF08A" />
          </linearGradient>
        </defs>

        {/* Left Bold Slanted Stem of the "U" (luminous white-silver for dark blue background) */}
        <path
          d="M21 24H37.5L31.2 57.5C29.6 66.2 33.4 71.5 42.2 71.5C45.6 71.5 49.2 70.6 52.2 68.8C47.5 74.6 40.2 78.2 31.8 78.2C20.2 78.2 14.5 70.2 16.9 57.2L21 24Z"
          fill="url(#udaanLeftStem)"
        />

        {/* Lower Wrapping Gold Ribbon Sweeping Up Right */}
        <path
          d="M12.5 55.8C13.6 71.2 26.2 79.4 40.8 74.6C53.6 70.4 62.6 54.4 67.8 33.4L62.6 31.4C56.2 50.8 47.6 63.2 36.8 66.2C26.4 69.0 17.4 64.6 12.5 55.8Z"
          fill="url(#udaanGoldMain)"
        />

        {/* Inner Tapered Gold Arc Ribbon Leading Toward Bird */}
        <path
          d="M17.2 54.5C22.4 61.8 32.0 63.4 41.4 58.6C50.2 54.2 57.2 42.4 61.8 29.2L58.4 28.4C53.4 41.2 46.6 51.4 38.8 55.4C31.0 59.4 22.8 59.0 17.2 54.5Z"
          fill="url(#udaanGoldAccent)"
        />

        {/* Soaring Golden Bird (Wings + Tail Plumes + Head & Beak) */}
        <path
          d="M44.2 29.5C50.4 25.0 54.8 22.2 57.4 19.8C52.6 14.8 46.8 9.2 41.6 4.8C46.8 6.8 52.8 11.4 56.6 15.2C54.6 11.8 52.4 8.8 49.8 6.2C54.4 8.6 58.8 12.2 61.8 15.6C63.6 14.2 65.8 13.6 68.0 14.2C69.8 14.7 71.2 15.8 74.6 16.0C71.8 17.4 70.0 18.2 69.4 19.6C68.4 22.2 66.0 24.4 62.2 25.8C57.0 27.6 50.8 28.4 44.2 29.5Z"
          fill="url(#udaanGoldMain)"
        />
      </svg>

      {/* Wordmark + Golden Tapered Hairline Tagline */}
      <div className="min-w-0 flex-1 leading-none space-y-0.5">
        <div className="flex items-baseline gap-1 whitespace-nowrap truncate">
          <span className="text-[15px] sm:text-[19px] font-black italic tracking-tight text-white">
            Udaan
          </span>
          <span className="text-[15px] sm:text-[19px] font-black italic tracking-tight text-[#FBBF24]">
            Finance
            <sup className="text-[8px] sm:text-[9px] not-italic text-amber-300 ml-0.5 font-bold">®</sup>
          </span>
        </div>

        <div className="flex items-center gap-1 min-w-0">
          <span
            aria-hidden="true"
            className="hidden sm:block w-3 h-[1.5px] rounded-full bg-gradient-to-r from-transparent to-[#FBBF24] shrink-0"
          />
          <span className="text-[8.5px] sm:text-[10px] font-semibold italic text-amber-100/90 tracking-wide truncate">
            {tagline}
          </span>
          <span
            aria-hidden="true"
            className="hidden sm:block w-3 h-[1.5px] rounded-full bg-gradient-to-l from-transparent to-[#FBBF24] shrink-0"
          />
        </div>
      </div>
    </div>
  );
};
