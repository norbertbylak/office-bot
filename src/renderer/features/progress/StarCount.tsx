import { Star } from "lucide-react";

export function StarCount({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
      <Star className="size-3.5 fill-honey text-honey" />
      {value}
    </span>
  );
}
