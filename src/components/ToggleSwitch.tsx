interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  size = 'md',
  disabled = false,
}: ToggleSwitchProps) {
  const trackClass =
    size === 'sm' ? 'h-[22px] w-[40px]' : 'h-[26px] w-[48px]';
  const thumbSize = size === 'sm' ? 'h-[16px] w-[16px]' : 'h-[20px] w-[20px]';
  const thumbTranslate =
    size === 'sm'
      ? checked
        ? 'translate-x-[21px]'
        : 'translate-x-[3px]'
      : checked
        ? 'translate-x-[25px]'
        : 'translate-x-[3px]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#151822] ${
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      } ${trackClass} ${
        checked
          ? 'bg-[#3B82F6] shadow-[0_0_12px_rgba(59,130,246,0.35)]'
          : 'bg-slate-900/[0.13] hover:bg-slate-900/[0.19] dark:bg-white/[0.12] dark:hover:bg-white/[0.18]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block transform rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-transform duration-200 ease-[cubic-bezier(0.34,1.3,0.64,1)] ${thumbSize} ${thumbTranslate}`}
      />
    </button>
  );
}
