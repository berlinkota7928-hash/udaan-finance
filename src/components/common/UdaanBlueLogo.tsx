import React from 'react';

interface UdaanBlueLogoProps {
  tagline?: string;
  compact?: boolean;
  onDarkHeader?: boolean;
}

export const UdaanBlueLogo: React.FC<UdaanBlueLogoProps> = ({
  compact = false,
  onDarkHeader = false,
}) => {
  return (
    <div
      className={`flex items-center gap-2 min-w-0 ${
        onDarkHeader
          ? 'bg-white px-2 sm:px-2.5 py-0.5 rounded-xl shadow-xs border border-white/60'
          : 'dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-xl'
      }`}
    >
      <img
        src="/assets/aistudio/WhatsApp_Image_2026-12-11_at_8.56.44_AM_9b924058.jpeg"
        alt="Udaan Finance - Loans for a Better Tomorrow"
        className={`${compact ? 'h-8 sm:h-10' : 'h-12 sm:h-14'} w-auto object-contain ${
          onDarkHeader ? 'mix-blend-normal' : 'mix-blend-multiply dark:mix-blend-normal'
        }`}
      />
    </div>
  );
};
