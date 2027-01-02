import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FoodDeliveryChannelResources } from "../features/f05_support/FoodDeliveryChannelResources";

afterEach(cleanup);

test("only an explicit named platform gives resource links, and clearing removes them", () => {
  const { rerender } = render(<FoodDeliveryChannelResources language="en" platform={null}/>);
  expect(screen.queryByTestId("food-delivery-channel-resources")).toBeNull();
  rerender(<FoodDeliveryChannelResources language="en" platform="zomato"/>);
  const app = screen.getByTestId("food-delivery-partner-app");
  expect(app.getAttribute("href")).toBe("https://play.google.com/store/apps/details?id=com.application.services.partner");
  expect(app.getAttribute("rel")).toBe("noopener noreferrer");
  expect(app.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(screen.getByTestId("food-delivery-partner-terms").getAttribute("href")).toBe("https://www.eternal.com/policies/online-ordering/");
  expect(screen.getByRole("note").textContent).toContain("not approval");
  expect(screen.getByTestId("food-delivery-channel-resources").textContent).toContain("payment dates");
  rerender(<FoodDeliveryChannelResources language="en" platform="swiggy"/>);
  expect(screen.getByTestId("food-delivery-partner-app").getAttribute("href")).toBe("https://play.google.com/store/apps/details?id=in.swiggy.partnerapp");
  expect(screen.queryByTestId("food-delivery-partner-terms")).toBeNull();
  rerender(<FoodDeliveryChannelResources language="en" platform={null}/>);
  expect(screen.queryByTestId("food-delivery-channel-resources")).toBeNull();
});

test.each(["en", "te", "hi"] as const)("localized %s navigation exposes exactly three checks, no forms or account actions", (language) => {
  const { container } = render(<FoodDeliveryChannelResources language={language} platform="zomato"/>);
  expect(screen.getByTestId("food-delivery-channel-resources").getAttribute("lang")).toBe(language);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByRole("note").textContent).toBeTruthy();
  expect(container.querySelector("form,input,button")).toBeNull();
});
