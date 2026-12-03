import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "sm";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  /** Renders a router link styled as a button. */
  to?: string;
}

export function buttonClassName(variant: Variant = "primary", size: Size = "md", className = "") {
  return `button button-${variant}${size === "sm" ? " button-sm" : ""} ${className}`.trim();
}

export function Button({ children, className = "", size = "md", to, variant = "primary", ...props }: ButtonProps) {
  const classes = buttonClassName(variant, size, className);
  if (to) {
    return (
      <Link aria-label={props["aria-label"]} className={classes} title={props.title} to={to}>
        {children}
      </Link>
    );
  }
  return (
    <button className={classes} type="button" {...props}>
      {children}
    </button>
  );
}
