import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FounderTools, type FounderToolsProps } from "../FounderTools";

const mocks = vi.hoisted(() => ({ catalog: vi.fn(), rehearse: vi.fn() }));
vi.mock("../../api/client", () => ({ apiClient: {coFounderCatalogDraft: mocks.catalog, coFounderRehearse: mocks.rehearse} }));

const props: FounderToolsProps = {
  language: "en", hideAmounts: false, onPrompt: vi.fn(),
  activeBusiness: {business_key: "home_tuition", title: "Home tuition",
    pricing_snapshot: {selling_price_per_unit_inr: "777.14"}},
};
const select = (name: string) => fireEvent.click(screen.getByRole("button", {name}));
const enter = (price: string) => fireEvent.change(screen.getByRole("textbox", {name: /price in rupees/i}), {target: {value: price}});

describe("FounderTools scoped integration", () => {
  it("renders only a confirmed poster and removes its share link in privacy mode", async () => {
    const ctx = { fillStyle: "", textBaseline: "", font: "", fillRect: vi.fn(), fillText: vi.fn() };
    const browser = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    try {
      const ui = render(<FounderTools {...props} />);
      select("Make a poster");
      enter("125.5");
      fireEvent.click(screen.getByRole("checkbox"));
      select("Preview poster");
      await waitFor(() => expect(ctx.fillText).toHaveBeenCalledWith("₹125.50", expect.any(Number), expect.any(Number), expect.any(Number)));
      const share = screen.getByRole("link", {name: "Open WhatsApp"});
      expect(decodeURIComponent(share.getAttribute("href") ?? "")).toContain("₹125.50");
      ui.rerender(<FounderTools {...props} hideAmounts />);
      expect(screen.queryByRole("link", {name: "Open WhatsApp"})).not.toBeInTheDocument();
      expect(ui.container.querySelector("canvas")).toBeNull();
    } finally { browser.mockRestore(); }
  });
  it("requires explicit price approval, clears on privacy and suppresses late upload response", async () => {
    mocks.catalog.mockReset();
    let signal: AbortSignal | undefined;
    mocks.catalog.mockImplementation((_body, _token, received) => {
      signal = received;
      return new Promise(() => {});
    });
    const ui = render(<FounderTools {...props} />);
    select("Make a catalog draft");
    expect(screen.getByRole("textbox", {name: /price in rupees/i})).toHaveValue("");
    expect(screen.getByRole("button", {name: "Create draft"})).toBeDisabled();
    enter("125.5");
    expect(screen.getByRole("button", {name: "Create draft"})).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    select("Create draft");
    expect(mocks.catalog).toHaveBeenCalledWith(expect.objectContaining({price_inr: "125.50", approved: true}),
      undefined, expect.any(AbortSignal));
    ui.rerender(<FounderTools {...props} hideAmounts />);
    expect(signal?.aborted).toBe(true);
    expect(ui.container.textContent).not.toContain("125");
    expect(screen.queryByRole("textbox", {name: /price in rupees/i})).not.toBeInTheDocument();
    expect(screen.getByRole("button", {name: "Prepare my PDF"})).toBeDisabled();
  });

  it("renders an untranslated identifier-free human checklist, edits and clears stale drafts", async () => {
    mocks.catalog.mockResolvedValueOnce({ mode:"sandbox", status:"draft", payload:{
      business_key:"home_tuition", name:"Home tuition", track:"education_local", published:false, validated:false,
      missing:["teaching_mode", "internal_field"], draft:{},
    }});
    const ui = render(<FounderTools {...props} confirmedPrice={{amountInr:"149.50"}} />);
    select("Make a catalog draft");
    expect(screen.getByRole("textbox", {name: /price in rupees/i})).toHaveValue("149.50");
    fireEvent.click(screen.getByRole("checkbox"));
    select("Create draft");
    expect(await screen.findByText("Choose in person or online.")).toBeInTheDocument();
    expect(ui.container.textContent).not.toMatch(/internal_field|teaching_mode/);
    expect(screen.getByRole("button", {name: "Download draft"})).toBeEnabled();
    enter("150");
    expect(screen.queryByRole("button", {name: "Download draft"})).not.toBeInTheDocument();
    expect(screen.getByRole("button", {name: "Create draft"})).toBeDisabled();
  });

  it("runs all three practice steps without starting a second recorder", async () => {
    mocks.rehearse.mockImplementation(({role, step}) => Promise.resolve({
      role, step, complete: step === 3, next_step: step === 3 ? null : step + 1,
      prompt: `Practice question ${step}`, coaching_tip: "Start short.", anti_scam_tip: "Bring only what is needed.",
    }));
    render(<FounderTools {...props} />);
    select("Practise an office visit");
    select("Bank");
    expect(await screen.findByText("Practice question 1")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), {target:{value:"Home lessons ABCDE1234X"}});
    select("Next practice question");
    expect(await screen.findByText("Practice question 2")).toBeInTheDocument();
    expect(mocks.rehearse).toHaveBeenLastCalledWith(expect.objectContaining({utterance:"Home lessons"}),
      undefined, expect.any(AbortSignal));
    select("Next practice question");
    expect(await screen.findByText("Practice question 3")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", {name: "Next practice question"})).not.toBeInTheDocument());
  });
});
