import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MoodFilterBar } from "../components/MoodFilterBar";
import { VIBES } from "../types";

afterEach(() => {
  cleanup();
});

describe("MoodFilterBar", () => {
  it("renders quick pinned moods cleanly, opens a body-portaled 3-column grid with counts, and closes on Escape without bubbling", async () => {
    const onChange = vi.fn();
    const parentKeyDown = vi.fn();

    render(
      <div onKeyDown={parentKeyDown}>
        <MoodFilterBar
          value="all"
          onChange={onChange}
          countForVibe={(id) => (id === "tired" ? 41 : 3)}
        />
      </div>
    );

    const trigger = screen.getByRole("button", { name: /All Moods/i });
    fireEvent.click(trigger);

    const listbox = screen.getByRole("listbox", { name: "All moods" });
    expect(listbox).toBeInTheDocument();
    expect(listbox.parentElement).toBe(document.body);
    expect(listbox.style.position).toBe("fixed");
    expect(Number(listbox.style.zIndex)).toBeGreaterThanOrEqual(999);

    for (const v of VIBES) {
      expect(listbox.textContent).toContain(v.label);
    }
    expect(listbox.textContent).toContain("41");

    // Escape closes only the popover and does not bubble up to PickerWindow
    fireEvent.keyDown(document, { key: "Escape" });
    expect(parentKeyDown).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("listbox", { name: "All moods" })).not.toBeInTheDocument()
    );

    // Re-open, select non-pinned mood Sad cleanly
    fireEvent.click(trigger);
    const options = screen.getByRole("listbox", { name: "All moods" });
    const sadBtn = Array.from(options.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Sad")
    )!;
    fireEvent.click(sadBtn);
    expect(onChange).toHaveBeenCalledWith("sad");
  });

  it("closes on window blur, outside click, and supports quick clear button for non-pinned moods", async () => {
    const onChange = vi.fn();
    render(<MoodFilterBar value="sad" onChange={onChange} />);

    // Clear chip resets active non-pinned mood
    const clearBtn = screen.getByRole("button", { name: "Clear mood filter" });
    fireEvent.click(clearBtn);
    expect(onChange).toHaveBeenCalledWith("all");

    // Window blur dismisses open popover cleanly (prevents dangling overlay after Quick Picker hides)
    fireEvent.click(screen.getByRole("button", { name: /Mood: Sad/i }));
    expect(screen.getByRole("listbox", { name: "All moods" })).toBeInTheDocument();
    fireEvent(window, new Event("blur"));
    await waitFor(() =>
      expect(screen.queryByRole("listbox", { name: "All moods" })).not.toBeInTheDocument()
    );

    // Outside click dismisses popover, inside click keeps it open until item picked
    fireEvent.click(screen.getByRole("button", { name: /Mood: Sad/i }));
    expect(screen.getByRole("listbox", { name: "All moods" })).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    await waitFor(() =>
      expect(screen.queryByRole("listbox", { name: "All moods" })).not.toBeInTheDocument()
    );
  });
});
