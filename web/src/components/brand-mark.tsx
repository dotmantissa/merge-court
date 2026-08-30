import type { SVGProps } from "react";

export function BrandMark({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path
        d="M24 7V39M14 14H34M10 14L5 25H15L10 14ZM38 14L33 25H43L38 14Z"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 25C6.5 29 13.5 29 15 25M33 25C34.5 29 41.5 29 43 25M15 39H33"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="24" cy="7" r="3.5" fill="currentColor" />
      <circle cx="24" cy="39" r="3.5" fill="currentColor" />
    </svg>
  );
}
