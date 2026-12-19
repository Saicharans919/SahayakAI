interface BrandMarkProps {
  size?: "sm" | "md";
}

/**
 * Minimal civic geometric "S" monogram for SahayakAI.
 * Replaces generic AI-sparkle icons across all screens.
 */
export function BrandMark({ size = "sm" }: BrandMarkProps) {
  const dim = size === "md" ? "h-12 w-12 rounded-2xl" : "h-10 w-10 rounded-xl";
  const svgDim = size === "md" ? "h-6 w-6" : "h-5 w-5";
  return (
    <span
      className={`inline-flex ${dim} shrink-0 items-center justify-center bg-primary text-primaryInk`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={svgDim}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M16.5 6.75C15.4 5.65 13.85 5 12 5C9.24 5 7 6.57 7 8.5C7 10.43 9.24 11.5 12 12C14.76 12.5 17 13.57 17 15.5C17 17.43 14.76 19 12 19C10.05 19 8.35 18.22 7.25 16.95"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
