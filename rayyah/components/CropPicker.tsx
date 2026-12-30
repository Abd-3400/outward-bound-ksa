"use client";
import { useState } from "react";
import { KNOWN_CROPS, MAX_CROPS, TAIF_CROPS } from "@/lib/crops";

interface Props {
  value: string[];
  onChange: (crops: string[]) => void;
  error?: string;
}

export default function CropPicker({ value, onChange, error }: Props) {
  const [text, setText] = useState("");
  const full = value.length >= MAX_CROPS;
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter((v) => v !== c) : [...value, c]);
  const name = text.trim().replace(/\s+/g, " ");
  const add = () => {
    if (name.length < 2 || full) return;
    if (!value.includes(name)) onChange([...value, name]);
    setText("");
  };
  const chip = (c: string) => (
    <button key={c} type="button" className="chip" aria-pressed={value.includes(c)} disabled={full && !value.includes(c)} onClick={() => toggle(c)}>
      {c}
    </button>
  );
  const own = value.filter((c) => !KNOWN_CROPS.includes(c));

  return (
    <fieldset className="crops" aria-describedby="crops-d">
      <legend>محاصيل المزرعة</legend>
      {TAIF_CROPS.map((g) => (
        <div key={g.group} className="chips" role="group" aria-label={g.group}>
          <span>{g.group}</span>
          {g.items.map(chip)}
        </div>
      ))}
      {own.length > 0 && (
        <div className="chips" role="group" aria-label="أضفتها">
          <span>أضفتها</span>
          {own.map(chip)}
        </div>
      )}
      <div className="add">
        <input
          aria-label="محصول آخر"
          placeholder="محصول آخر"
          maxLength={40}
          value={text}
          aria-invalid={!!error}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn" disabled={name.length < 2 || full} onClick={add}>
          أضف
        </button>
      </div>
      <p id="crops-d" className={error ? "hint bad" : "hint"}>
        {error ?? (full ? `بلغت الحد الأعلى، وهو ${MAX_CROPS} محصولاً.` : "اختر كل ما ينطبق.")}
      </p>
    </fieldset>
  );
}
