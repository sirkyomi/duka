import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  LOCALE_REGISTRY,
  useI18n,
  type LanguagePreference,
  type LocaleMetadata,
  type SupportedLocale,
} from "./i18n";

type Props = {
  value: LanguagePreference;
  systemLocale: SupportedLocale;
  availableLocales: LocaleMetadata[];
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
  align?: "left" | "right";
  onChange: (next: LanguagePreference) => void;
};

export function LanguageDropdown({
  value,
  systemLocale,
  availableLocales,
  disabled = false,
  ariaLabel,
  className,
  align = "right",
  onChange,
}: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const options: Array<{ id: LanguagePreference; label: string }> = [
    {
      id: "system",
      label: t("settings.language.systemOption", {
        language: LOCALE_REGISTRY[systemLocale].meta.nativeName,
      }),
    },
    ...availableLocales.map((entry) => ({
      id: entry.code as LanguagePreference,
      label: entry.nativeName,
    })),
  ];

  const selected = options.find((o) => o.id === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const curIdx = options.findIndex((o) => o.id === value);
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const nextIdx = (curIdx + delta + options.length) % options.length;
        onChange(options[nextIdx].id);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, value, options.length, onChange]);

  return (
    <div
      className={"lang-dropdown" + (className ? " " + className : "")}
      ref={rootRef}
    >
      <button
        type="button"
        className={"lang-dropdown-trigger" + (open ? " is-open" : "")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{selected.label}</span>
        <ChevronDown className="lang-dropdown-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div
          className={
            "popup lang-dropdown-menu" + (align === "right" ? " is-right" : "")
          }
          role="listbox"
          aria-label={ariaLabel}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {options.map((opt) => {
            const isSelected = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={
                  "lang-dropdown-option" + (isSelected ? " is-selected" : "")
                }
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                <span className="lang-dropdown-check-slot" aria-hidden="true">
                  {isSelected && <Check className="lang-dropdown-check" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
