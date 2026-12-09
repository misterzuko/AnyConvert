import { Files, Layers } from 'lucide-preact';
import { useI18n } from '../../i18n/useI18n';

export interface MergeOutputToggleProps {
  merge: boolean;
  disabled?: boolean;
  onChange: (merge: boolean) => void;
}

/**
 * Shared two-pill toggle allowing users to choose between merging multiple
 * inputs into a single output file (default) or converting each file separately.
 */
export function MergeOutputToggle({
  merge,
  disabled = false,
  onChange,
}: MergeOutputToggleProps) {
  const { t } = useI18n();

  return (
    <div
      data-testid="merge-output-toggle"
      className="flex flex-col gap-1.5 text-xs font-medium text-slate-700"
    >
      <span>{t.converter.mergeOutputLabel}</span>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={merge}
          data-testid="merge-option-merged"
          onClick={() => onChange(true)}
          className={`clay-pill clay-focus inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-semibold disabled:opacity-50 ${
            merge ? 'clay-pill-active' : 'text-slate-700'
          }`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.converter.mergeOutputMerged}</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          aria-pressed={!merge}
          data-testid="merge-option-separate"
          onClick={() => onChange(false)}
          className={`clay-pill clay-focus inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-semibold disabled:opacity-50 ${
            !merge ? 'clay-pill-active' : 'text-slate-700'
          }`}
        >
          <Files className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.converter.mergeOutputSeparate}</span>
        </button>
      </div>
      <p className="text-[11px] font-normal text-slate-500">
        {merge
          ? t.converter.mergeOutputMergedHint
          : t.converter.mergeOutputSeparateHint}
      </p>
    </div>
  );
}
