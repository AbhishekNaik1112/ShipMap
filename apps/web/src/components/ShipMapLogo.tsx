import type { SVGProps } from "react";

export function ShipMapLogo({
  className = "h-5 w-5 shrink-0 text-ink",
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="5.25" cy="18.25" r="2.1" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="11.25" cy="12" r="1.9" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M7.4 18.25H13.4C15.9 18.25 17.25 16.9 17.25 15.1C17.25 13.3 15.9 12 13.4 12"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.35 12H8.6C6.1 12 4.75 10.65 4.75 8.85C4.75 7.05 6.1 5.75 8.6 5.75H14.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.6 3.9L14.85 5.75L12.6 7.6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="18.75"
        cy="5.75"
        r="2.35"
        stroke="var(--sm-color-accent-primary)"
        strokeWidth="2"
      />
    </svg>
  );
}
