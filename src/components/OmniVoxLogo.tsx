import React from 'react';

interface OmniVoxLogoProps {
  variant?: 'banner' | 'compact';
}

export const OMNIVOX_EMBLEM_SRC = '/assets/aistudio/Omnivox_studio__2__54eef34d.png';

export const OmniVoxLogo: React.FC<OmniVoxLogoProps> = ({ variant = 'banner' }) => {
  if (variant === 'compact') {
    return (
      <div className="flex items-center gap-2.5 select-none min-w-0">
        <div className="w-11 h-11 rounded-xl bg-[#062430] ring-1 ring-[#22C8DA]/60 flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
          <img
            src={OMNIVOX_EMBLEM_SRC}
            alt="OmniVox Studio Emblem"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain p-0.5 brightness-110 contrast-105"
          />
        </div>
        <div className="leading-none min-w-0">
          <div className="font-brand text-xl font-extrabold tracking-tight truncate">
            <span className="text-white">Omni</span>
            <span className="text-[#4CE0EC]">Vox</span>
          </div>
          <div className="text-[11px] font-medium text-[#B8D8DF] mt-0.5 truncate">
            Every Word into Work
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3.5 sm:gap-5 select-none min-w-0">
      {/* High-contrast Midnight Teal Medallion Frame so the emblem pops sharply off the light ice-mist banner */}
      <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-2xl bg-[#062430] flex items-center justify-center shrink-0 overflow-hidden ring-2 ring-[#1557C0]/30 shadow-[0_8px_22px_rgba(6,36,48,0.22)]">
        <img
          src={OMNIVOX_EMBLEM_SRC}
          alt="OmniVox Studio Emblem"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain p-1 brightness-110 contrast-110 saturate-110"
        />
      </div>
      <div className="flex flex-col justify-center min-w-0">
        <span className="font-brand text-[26px] sm:text-[42px] font-extrabold leading-none tracking-[-0.03em] whitespace-nowrap">
          <span className="text-[#062430]">Omni</span>
          <span className="text-[#1557C0]">Vox</span>
        </span>
        <span className="text-xs sm:text-[15px] font-semibold tracking-[0.03em] text-[#2B5160] mt-1.5 whitespace-nowrap">
          Every Word into Work
        </span>
      </div>
    </div>
  );
};
