import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> {
  /** Spoken name; icon-only buttons are unusable for screen readers without it. */
  label: string;
  icon: LucideIcon;
  tone?: "neutral" | "danger";
  size?: number;
}

export function IconButton({ className = "", icon: Icon, label, size = 17, tone = "neutral", ...props }: IconButtonProps) {
  return (
    <button
      aria-label={label}
      className={`icon-button${tone === "danger" ? " icon-button-danger" : ""} ${className}`.trim()}
      title={label}
      type="button"
      {...props}
    >
      <Icon aria-hidden="true" size={size} />
    </button>
  );
}
