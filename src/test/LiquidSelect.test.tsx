import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiquidSelect } from "../components/LiquidSelect";

afterEach(cleanup);

const OPTIONS = [
  { value: "smart", label: "Smart (Auto)", description: "Adapts per app" },
  { value: "link", label: "Native GIF Link", description: "Direct URL" },
  { value: "file", label: "GIF File", description: "Copies .gif binary" },
];

describe("LiquidSelect", () => {
  it("opens, renders option descriptions, selects an item, and closes", async () => {
    const onChange = vi.fn();
    render(<LiquidSelect value="smart" options={OPTIONS} onChange={onChange} />);

    const trigger = screen.getByRole("button");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Direct URL")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Native GIF Link"));

    expect(onChange).toHaveBeenCalledWith("link");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(screen.queryByText("Direct URL")).not.toBeInTheDocument()
    );
  });

  it("closes dropdown on Escape key", async () => {
    render(<LiquidSelect value="smart" options={OPTIONS} onChange={vi.fn()} />);
    const trigger = screen.getByRole("button");
    fireEvent.click(trigger);
    expect(screen.getByText("Copies .gif binary")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(screen.queryByText("Copies .gif binary")).not.toBeInTheDocument()
    );
  });
});
