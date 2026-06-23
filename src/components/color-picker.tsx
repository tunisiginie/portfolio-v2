"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const PALETTE = [
  "#6366f1", "#8b5cf6", "#ec4899", "#f43f5e",
  "#f59e0b", "#eab308", "#10b981", "#14b8a6",
  "#06b6d4", "#3b82f6", "#a855f7", "#94a3b8",
];

export function ColorPicker({
  color,
  onChange,
  label,
}: {
  color: string;
  onChange: (color: string) => void;
  label?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label ? `Change color for ${label}` : "Change color"}
        className="size-3.5 shrink-0 rounded-full ring-offset-2 ring-offset-background transition hover:ring-2 hover:ring-ring"
        style={{ backgroundColor: color }}
      />
      <PopoverContent className="glass w-auto p-3">
        <div className="grid grid-cols-6 gap-2">
          {PALETTE.map((c) => (
            <button
              key={c}
              onClick={() => onChange(c)}
              aria-label={c}
              className="size-6 rounded-full ring-offset-2 ring-offset-background transition hover:ring-2 hover:ring-ring data-[active=true]:ring-2"
              data-active={c.toLowerCase() === color.toLowerCase()}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
