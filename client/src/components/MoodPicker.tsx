import { MOOD_LABELS } from "@fitcheck/shared";

export const MOOD_FACES: Record<number, string> = { 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" };

export function MoodPicker({ value, onChange }: { value: number | null; onChange: (score: number) => void }) {
  return (
    <div className="mood-picker" role="radiogroup" aria-label="How are you feeling?">
      {[1, 2, 3, 4, 5].map((score) => (
        <button
          key={score}
          type="button"
          role="radio"
          aria-checked={value === score}
          className={`mood-option ${value === score ? "selected" : ""}`}
          onClick={() => onChange(score)}
        >
          <span className="mood-face" aria-hidden>
            {MOOD_FACES[score]}
          </span>
          <span>{MOOD_LABELS[score]}</span>
        </button>
      ))}
    </div>
  );
}
