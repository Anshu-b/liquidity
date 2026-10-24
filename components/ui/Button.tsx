/**
 * @module
 * Primary action control for Liquidity.
 * Variants map to the design tokens. Color is never the only signal: the label
 * is always text. Use `ButtonLink` for navigation so a link is not wrapped
 * around a button.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";

/** Visual weight of a button. `danger` is for a denial or a destructive confirmation. */
export type ButtonVariant = "primary" | "secondary" | "danger";

/**
 * Props for `Button`.
 * Native button attributes are forwarded. `type` defaults to `button` so a
 * control inside a future form does not submit by accident.
 */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "bg-forest text-canvas hover:opacity-90",
  secondary: "border border-line bg-surface text-ink hover:bg-mint",
  danger: "border border-error bg-surface text-error hover:bg-canvas",
};

const BASE_CLASS =
  "inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-medium transition duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";

/**
 * A semantic button using the forest / surface / error tokens.
 *
 * @param props - Variant plus native button props. Children are the visible label.
 * @returns A `<button>` with a visible focus ring.
 * Side effects: none. The caller owns the click handler.
 */
export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BASE_CLASS} disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASS[variant]} ${className}`}
      {...props}
    />
  );
}

/** Props for a navigation control that looks like a button and is a real link. */
export interface ButtonLinkProps {
  href: string;
  variant?: ButtonVariant;
  children: ReactNode;
  className?: string;
}

/**
 * A link styled as a button.
 *
 * @param props - Destination, variant, and visible label.
 * @returns An anchor. It does not submit a form.
 * Side effects: client navigation via Next.js.
 */
export function ButtonLink({
  href,
  variant = "primary",
  children,
  className = "",
}: ButtonLinkProps) {
  return (
    <Link href={href} className={`${BASE_CLASS} ${VARIANT_CLASS[variant]} ${className}`}>
      {children}
    </Link>
  );
}
