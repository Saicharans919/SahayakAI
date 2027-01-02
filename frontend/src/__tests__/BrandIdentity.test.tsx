import { fireEvent, render, screen } from "@testing-library/react";
import installedIcon from "/icon.svg?raw";
import { describe, expect, it } from "vitest";
import { BlueprintApp } from "../BlueprintApp";
import { BrandMark } from "../components/BrandMark";

const installed = new DOMParser().parseFromString(
  installedIcon,
  "image/svg+xml",
);

function geometry(root: ParentNode) {
  return Array.from(root.querySelectorAll("circle, path")).map(shape => ({
    tag: shape.tagName.toLowerCase(),
    cx: shape.getAttribute("cx"),
    cy: shape.getAttribute("cy"),
    r: shape.getAttribute("r"),
    d: shape.getAttribute("d"),
  }));
}

describe("SahayakAI companion identity", () => {
  it.each(["sm", "md"] as const)("matches the installed icon and remains decorative (%s)", size => {
    const { container } = render(<BrandMark size={size} />);
    const mark = container.firstElementChild;
    const svg = mark?.querySelector("svg");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveClass("shrink-0", "bg-primary", "text-primaryInk");
    expect(mark).toHaveClass(size === "md" ? "h-12" : "h-10", size === "md" ? "w-12" : "w-10");
    expect(svg).toHaveAttribute("focusable", "false");
    expect(svg).toHaveAttribute("fill", "currentColor");
    expect(svg).toHaveAttribute("viewBox", installed.documentElement.getAttribute("viewBox"));
    const symbols = geometry(installed.documentElement);
    expect(symbols.map(s => s.tag)).toEqual(["circle", "circle", "path"]);
    expect(geometry(svg!)).toEqual(symbols);
    expect(installed.querySelector("rect")?.getAttribute("width")).toBe("32");
    expect(installed.querySelector("rect")?.getAttribute("height")).toBe("32");
    expect(installed.querySelector("rect")?.getAttribute("fill")).toBe("#0e5e56");
    expect(installed.querySelector("image, script, foreignObject")).toBeNull();
    expect(svg?.querySelector("image, script, foreignObject")).toBeNull();
  });

  it.each(["en", "te", "hi"] as const)("keeps a readable wordmark through the language and guided headers (%s)", locale => {
    const { container } = render(<BlueprintApp />);
    const welcome = container.querySelector(".welcome-brand");
    expect(welcome).toHaveTextContent("SahayakAI");
    expect(geometry(welcome!)).toEqual(geometry(installed.documentElement));
    fireEvent.click(screen.getByTestId("start-select-" + locale));
    expect(screen.getByTestId("audience-gate")).toBeVisible();
    const header = container.querySelector(".trial-wordmark");
    expect(header).toHaveTextContent("SahayakAI");
    expect(geometry(header!)).toEqual(geometry(installed.documentElement));
  });
});
