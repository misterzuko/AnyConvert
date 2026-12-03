import { useI18n } from '../../../i18n/useI18n';

const SCALE_PRESETS = [
  { value: 1, label: '1x', title: '72 DPI' },
  { value: 1.5, label: '1.5x', title: '108 DPI' },
  { value: 2, label: '2x', title: '144 DPI' },
  { value: 3, label: '3x', title: '216 DPI' },
] as const;

export interface ScaleSelectorProps {
  value: number;
  disabled: boolean;
  onChange: (scale: number) => void;
}

export function ScaleSelector({ value, disabled, onChange }: ScaleSelectorProps) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
      <span>{t.converter.scaleLabel}</span>
      <div
        role="group"
        aria-label={t.converter.scaleLabel}
        className="clay-tile grid grid-cols-4 gap-1 p-1"
      >
        {SCALE_PRESETS.map((preset) => {
          const isActive = value === preset.value;
          return (
            <button
              key={preset.value}
              type="button"
              disabled={disabled}
              aria-pressed={isActive}
              title={preset.title}
              onClick={() => onChange(preset.value)}
              className={`clay-focus cursor-pointer rounded-xl px-2 py-1.5 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                isActive
                  ? 'clay-pill-active'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
