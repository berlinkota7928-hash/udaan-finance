import React from 'react';
import { LendingPartnerName } from '../../types/loan';
import { getWebsiteConfig } from '../../utils/storage';
import { shouldShowRbi } from '../../utils/presentationFilter';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'full' | 'icon';
}

/**
 * Aditya Birla Capital Logo with rising sunburst emblem
 */
export const AdityaBirlaLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#8B0000" />
        <circle cx="50" cy="54" r="16" fill="#FFC72C" />
        <path d="M50 20 L54 36 L46 36 Z" fill="#E85D04" />
        <path d="M26 30 L40 42 L34 46 Z" fill="#FFBA08" />
        <path d="M74 30 L66 46 L60 42 Z" fill="#D00000" />
        <path d="M15 52 L34 50 L34 58 Z" fill="#F48C06" />
        <path d="M85 52 L66 58 L66 50 Z" fill="#9D0208" />
        <path d="M28 72 L42 60 L38 66 Z" fill="#FAA307" />
        <path d="M72 72 L62 66 L58 60 Z" fill="#6A040F" />
        <path d="M24 64 C24 64 36 78 50 78 C64 78 76 64 76 64 Z" fill="#FFDD00" opacity="0.9" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#8B0000] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            ADITYA BIRLA
          </span>
          <span className="font-bold tracking-widest text-[#B31919] text-[10px] uppercase font-sans mt-0.5 whitespace-nowrap">
            CAPITAL
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Axis Bank Logo with burgundy geometric 'A' chevron
 */
export const AxisBankLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#861F41" />
        <path d="M50 18 L82 78 L63 78 L50 52 L37 78 L18 78 Z" fill="#FFFFFF" />
        <path d="M50 36 L66 68 L50 68 Z" fill="#861F41" />
        <path d="M50 52 L35 78 L65 78 Z" fill="#FF4A7A" opacity="0.3" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#861F41] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            AXIS BANK
          </span>
          <span className="text-[9px] sm:text-[10px] font-semibold text-slate-500 tracking-wider uppercase mt-0.5 whitespace-nowrap">
            Retail Asset Hub
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Si Creva Capital Services NBFC Logo
 */
export const SiCrevaLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#0F3876" />
        <path d="M50 18 L80 48 L50 78 L20 48 Z" stroke="#00C48C" strokeWidth="6" fill="none" strokeLinejoin="round" />
        <path d="M50 28 L70 48 L50 68 L30 48 Z" fill="#00B4D8" opacity="0.75" />
        <circle cx="50" cy="48" r="8" fill="#FFFFFF" />
        <circle cx="50" cy="48" r="4" fill="#0F3876" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#0F3876] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            SI CREVA CAPITAL
          </span>
          <span className="text-[9px] sm:text-[10px] font-bold text-[#009668] tracking-wider uppercase mt-0.5 whitespace-nowrap">
            {shouldShowRbi(getWebsiteConfig()) ? 'RBI Regd NBFC' : 'Authorized NBFC'}
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Muthoot Finance Logo (Iconic crimson shield + golden crest)
 */
export const MuthootFinanceLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#B91C1C" />
        <path d="M22 72 V30 L38 56 L50 36 L62 56 L78 30 V72 H65 V50 L50 70 L35 50 V72 H22 Z" fill="#FBBF24" />
        <circle cx="50" cy="22" r="6" fill="#FFFFFF" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#B91C1C] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            MUTHOOT FINANCE
          </span>
          <span className="text-[9px] sm:text-[10px] font-bold text-amber-800 tracking-wider uppercase mt-0.5 whitespace-nowrap">
            NBFC · Gold &amp; Credit
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Piramal Finance Logo (Iconic saffron & deep navy monogram)
 */
export const PiramalFinanceLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#1E293B" />
        <circle cx="50" cy="50" r="32" fill="#F97316" />
        <path d="M38 72 V28 H56 C67 28 73 34 73 44 C73 54 67 60 56 60 H48 V72 H38 Z M48 50 H55 C60 50 63 48 63 44 C63 40 60 38 55 38 H48 V50 Z" fill="#FFFFFF" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#0F172A] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            PIRAMAL FINANCE
          </span>
          <span className="text-[9px] sm:text-[10px] font-bold text-[#EA580C] tracking-wider uppercase mt-0.5 whitespace-nowrap">
            Capital &amp; Housing
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Home Credit Logo (Vibrant red emblem)
 */
export const HomeCreditLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#E11D48" />
        <path d="M22 46 L50 22 L78 46 V78 H58 V58 H42 V78 H22 V46 Z" fill="#FFFFFF" />
        <circle cx="50" cy="43" r="6" fill="#E11D48" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#BE123C] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            HOME CREDIT
          </span>
          <span className="text-[9px] sm:text-[10px] font-semibold text-slate-600 tracking-wider uppercase mt-0.5 whitespace-nowrap">
            India Finance NBFC
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * TVS Credit Logo (Deep royal blue + crimson speed stripe)
 */
export const TvsCreditLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#1E3A8A" />
        <path d="M16 32 H62 V42 H44 V74 H34 V42 H16 V32 Z" fill="#FFFFFF" />
        <path d="M58 58 L84 32 V48 L58 74 V58 Z" fill="#EF4444" />
        <path d="M68 74 L84 58 V74 H68 Z" fill="#FBBF24" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#1E3A8A] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            TVS CREDIT
          </span>
          <span className="text-[9px] sm:text-[10px] font-bold text-[#DC2626] tracking-wider uppercase mt-0.5 whitespace-nowrap">
            TVS Group NBFC
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Bajaj Finserv Logo (Classic royal blue 'B' badge)
 */
export const BajajFinservLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#003366" />
        <path d="M28 24 H56 C68 24 74 32 74 40 C74 46 70 51 62 53 C72 56 76 63 76 70 C76 80 66 84 52 84 H28 Z M42 36 V46 H52 C56 46 60 44 60 41 C60 38 56 36 52 36 Z M42 56 V72 H54 C58 72 62 70 62 64 C62 58 58 56 54 56 Z" fill="#FFFFFF" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-extrabold tracking-tight text-[#003366] text-xs sm:text-sm uppercase font-sans whitespace-nowrap">
            BAJAJ FINSERV
          </span>
          <span className="text-[9px] sm:text-[10px] font-bold text-sky-700 tracking-wider uppercase mt-0.5 whitespace-nowrap">
            Bajaj Finance Ltd
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Tata Capital Logo
 */
export const TataCapitalLogo: React.FC<LogoProps> = ({ className = '', size = 'md', variant = 'full' }) => {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={iconSize} height={iconSize} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
        <rect width="100" height="100" rx="18" fill="#0066B2" />
        <path d="M25 32 H75 V42 H56 V78 H44 V42 H25 Z" fill="#FFFFFF" />
      </svg>
      {variant === 'full' && (
        <div className="flex flex-col text-left leading-none">
          <span className="font-bold tracking-tight text-[#0066B2] text-xs uppercase whitespace-nowrap">
            TATA CAPITAL
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Universal Lending Partner Logo Resolver
 */
export const PartnerLogo: React.FC<{
  partner: LendingPartnerName | 'Unassigned' | string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'full' | 'icon';
  className?: string;
}> = ({ partner, size = 'md', variant = 'full', className = '' }) => {
  if (partner === 'Aditya Birla Capital') {
    return <AdityaBirlaLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'Axis Bank') {
    return <AxisBankLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'Si Creva Capital') {
    return <SiCrevaLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'Muthoot Finance') {
    return <MuthootFinanceLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'Piramal Finance') {
    return <PiramalFinanceLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'Home Credit') {
    return <HomeCreditLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'TVS Credit') {
    return <TvsCreditLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'Bajaj Finserv') {
    return <BajajFinservLogo size={size} variant={variant} className={className} />;
  }
  if (partner === 'Tata Capital') {
    return <TataCapitalLogo size={size} variant={variant} className={className} />;
  }

  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 44 : 34;
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <div
        style={{ width: iconSize, height: iconSize }}
        className="rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs"
      >
        NBFC
      </div>
      {variant === 'full' && (
        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
          {partner || 'Lending Consortium'}
        </span>
      )}
    </div>
  );
};
