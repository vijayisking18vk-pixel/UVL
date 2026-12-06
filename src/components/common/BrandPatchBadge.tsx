import React from 'react';
import { sound } from '../../utils/sound';

interface BrandPatchBadgeProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'press' | 'paper';
  interactive?: boolean;
}

export const DaasFourPointStar: React.FC<{ size?: number; className?: string }> = ({
  size = 14,
  className = ''
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 0Q13.1 10.9 24 12Q13.1 13.1 12 24Q10.9 13.1 0 12Q10.9 10.9 12 0Z" />
  </svg>
);

export const BrandPatchBadge: React.FC<BrandPatchBadgeProps> = ({
  size = 'md',
  variant = 'press',
  interactive = true
}) => {
  const handleClick = () => {
    if (interactive) {
      sound.patchStamp();
    }
  };

  const styles = {
    sm: {
      wordmark: 'text-[20px] sm:text-[22px] tracking-[-0.045em]',
      suffix: 'text-[12px] tracking-[-0.02em]',
      hq: 'text-[9px] px-1.5 py-0.5',
      star: 11
    },
    md: {
      wordmark: 'text-[24px] sm:text-[28px] tracking-[-0.045em]',
      suffix: 'text-[13px] sm:text-[14px] tracking-[-0.02em]',
      hq: 'text-[10px] px-2 py-0.5',
      star: 13
    },
    lg: {
      wordmark: 'text-[30px] sm:text-[36px] tracking-[-0.05em]',
      suffix: 'text-[15px] sm:text-[17px] tracking-[-0.025em]',
      hq: 'text-[10px] px-2 py-0.5',
      star: 16
    }
  }[size];

  const isPress = variant === 'press';

  return (
    <div
      onClick={handleClick}
      className={`relative inline-flex items-center gap-2 select-none ${
        interactive ? 'cursor-pointer hover:opacity-90 active:scale-[0.99]' : ''
      } transition-all duration-150 group`}
      title="DaaS.media HQ — Distribution by Design"
    >
      <DaasFourPointStar
        size={styles.star}
        className="text-[#ff86be] shrink-0 transition-transform duration-300 group-hover:rotate-45"
      />
      <div className="flex items-baseline leading-none">
        <span
          className={`daas-wordmark font-extrabold ${
            isPress ? 'text-[#f5f3ef]' : 'text-[#111111]'
          } ${styles.wordmark}`}
        >
          daas
        </span>
        <span
          className={`font-medium text-[#ff86be] ${styles.suffix}`}
        >
          .media
        </span>
      </div>
      <span
        className={`font-mono font-semibold uppercase tracking-widest rounded border ${
          isPress
            ? 'bg-white/10 text-[#f5f3ef] border-white/20'
            : 'bg-[#111111] text-[#ff86be] border-[#111111]'
        } ${styles.hq}`}
      >
        HQ
      </span>
    </div>
  );
};
