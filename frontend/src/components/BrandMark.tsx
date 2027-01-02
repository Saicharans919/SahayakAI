interface BrandMarkProps {
  size?: "sm" | "md";
}

/**
 * SahayakAI's companion emblem: two people meeting in a shared upward path.
 * Keep its geometry in sync with public/icon.svg so installed and in-app
 * surfaces use the same identity. The adjacent wordmark provides its name.
 */
export function BrandMark({ size = "sm" }: BrandMarkProps) {
  const dim = size === "md" ? "h-12 w-12 rounded-2xl" : "h-10 w-10 rounded-xl";
  return (
    <span
      className={`inline-flex ${dim} shrink-0 items-center justify-center bg-primary text-primaryInk`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        className="h-full w-full"
        fill="currentColor"
        focusable="false"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="10.65" cy="9" r="2.7" />
        <circle cx="21.35" cy="8.1" r="2.7" />
        <path d="M10.7 13.2c1.4 0 2.45.45 3.5 1.45l2.05 2 3.3-4.05c.5-.6 1.15-.95 2-.95 2.15 0 3.95 1.85 3.95 4.2v7.4h-4.1v-6.4l-4.8 5.65a1 1 0 0 1-1.4.1L10.7 19v4.25H6.5V17.4c0-2.35 1.85-4.2 4.2-4.2Z" />
      </svg>
    </span>
  );
}
