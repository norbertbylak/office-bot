import { Hint } from "./Hint";
import type { ComponentPropsWithRef } from "react";

type NativeButtonProps = ComponentPropsWithRef<"button">;

interface ButtonProps extends NativeButtonProps {
  tone?: "neutral" | "primary" | "ghost";
  pill?: boolean;
}

interface IconButtonProps extends NativeButtonProps {
  label: string;
  filled?: boolean;
  hintSide?: "top" | "right";
}

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 text-[13px] font-medium transition-colors disabled:opacity-40 [&_svg]:size-4";
const tones = {
  neutral: "bg-raised text-ink hover:bg-hover",
  primary: "bg-ink text-panel hover:bg-white",
  ghost: "text-muted hover:bg-hover hover:text-ink",
};

export function Button({
  tone = "neutral",
  pill,
  className = "",
  ...props
}: ButtonProps) {
  const shape = pill ? "rounded-full" : "rounded-lg";

  return (
    <button
      type="button"
      className={`${base} ${shape} ${tones[tone]} min-h-8 px-3 ${className}`}
      {...props}
    />
  );
}

export function IconButton({
  label,
  filled,
  hintSide = "top",
  className = "",
  ...props
}: IconButtonProps) {
  const appearance = filled
    ? "rounded-full bg-ink text-panel hover:bg-white"
    : "rounded-lg text-muted hover:bg-hover hover:text-ink";

  return (
    <Hint label={label} side={hintSide}>
      <button
        type="button"
        aria-label={label}
        className={`${base} size-8 ${appearance} ${className}`}
        {...props}
      />
    </Hint>
  );
}
