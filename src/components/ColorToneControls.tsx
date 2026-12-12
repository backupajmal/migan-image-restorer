import { Fragment, type MouseEvent } from "react";
import type { AdjustmentValues } from "../utils/imageOps";
import {
  COLOR_SLIDER_GROUPS,
  formatSignedValue,
  type ColorSliderSpec,
  type NumericAdjustmentKey
} from "../utils/colorSliders";

export interface ColorToneControlsProps {
  adjustments: AdjustmentValues;
  onChange: (patch: Partial<AdjustmentValues>) => void;
  onResetSlider?: (key: NumericAdjustmentKey) => void;
  layout: "column" | "grid";
  disabled?: boolean;
  showChangedHighlight?: boolean;
  formatSigned?: boolean;
  labelOverrides?: Partial<Record<NumericAdjustmentKey, string>>;
}

function formatSliderValue(spec: ColorSliderSpec, value: number, formatSigned: boolean): string {
  const numText = formatSigned && spec.signed ? formatSignedValue(value) : String(value);
  return spec.unit ? `${numText}${spec.unit}` : numText;
}

export function ColorToneControls({
  adjustments,
  onChange,
  onResetSlider,
  layout,
  disabled = false,
  showChangedHighlight = false,
  formatSigned = true,
  labelOverrides
}: ColorToneControlsProps) {
  const resetTitle = onResetSlider ? "Double-click to reset" : undefined;

  if (layout === "column") {
    return (
      <>
        {COLOR_SLIDER_GROUPS.map(group => (
          <div key={group.id} className="tone-group">
            {group.label && <div className="tone-group-label">{group.label}</div>}
            <div className="adj-sliders-col">
              {group.sliders.map(spec => {
                const value = adjustments[spec.key];
                const label = labelOverrides?.[spec.key] ?? spec.label;
                const formatted = formatSliderValue(spec, value, formatSigned);
                const isChanged = showChangedHighlight && value !== spec.defaultValue;
                const handleReset = onResetSlider ? () => onResetSlider(spec.key) : undefined;
                return (
                  <label key={spec.key} className="slider-field">
                    <span title={resetTitle} onDoubleClick={handleReset}>
                      {label} <b className={isChanged ? "changed" : undefined}>{formatted}</b>
                    </span>
                    <input
                      type="range"
                      min={spec.min}
                      max={spec.max}
                      value={value}
                      disabled={disabled}
                      title={resetTitle}
                      onChange={e => onChange({ [spec.key]: Number(e.target.value) })}
                      onDoubleClick={handleReset}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      {COLOR_SLIDER_GROUPS.map(group => (
        <Fragment key={group.id}>
          {group.label && <div className="tone-group-label">{group.label}</div>}
          <div className="adj-sliders">
            {group.sliders.map(spec => {
              const value = adjustments[spec.key];
              const label = labelOverrides?.[spec.key] ?? spec.label;
              const formatted = formatSliderValue(spec, value, formatSigned);
              const isChanged = showChangedHighlight && value !== spec.defaultValue;
              const handleLabelReset = onResetSlider ? () => onResetSlider(spec.key) : undefined;
              const handleInputReset = onResetSlider
                ? (e: MouseEvent<HTMLInputElement>) => {
                    e.stopPropagation();
                    onResetSlider(spec.key);
                  }
                : undefined;
              return (
                <label key={spec.key} title={resetTitle} onDoubleClick={handleLabelReset}>
                  {label} <b className={isChanged ? "changed" : undefined}>{formatted}</b>
                  <input
                    type="range"
                    min={spec.min}
                    max={spec.max}
                    value={value}
                    disabled={disabled}
                    title={resetTitle}
                    onChange={e => onChange({ [spec.key]: Number(e.target.value) })}
                    onDoubleClick={handleInputReset}
                  />
                </label>
              );
            })}
          </div>
        </Fragment>
      ))}
    </>
  );
}
