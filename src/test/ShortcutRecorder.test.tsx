import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatShortcutTokens, ShortcutRecorder } from "../components/ShortcutRecorder";

afterEach(cleanup);

describe("ShortcutRecorder", () => {
  it("formats Tauri shortcut strings into clean key tokens", () => {
    expect(formatShortcutTokens("CommandOrControl+Shift+G")).toEqual([
      "Ctrl",
      "Shift",
      "G",
    ]);
    expect(formatShortcutTokens("Super+Alt+M")).toEqual(["Win", "Alt", "M"]);
  });

  it("captures a new combination and confirms via the check button", () => {
    const onConfirm = vi.fn();
    render(
      <ShortcutRecorder value="CommandOrControl+Shift+G" onConfirm={onConfirm} />
    );

    fireEvent.click(screen.getByText("Edit"));
    expect(screen.getByText("Press key combination...")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true, shiftKey: true });
    expect(screen.getByText("K")).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Confirm shortcut"));
    expect(onConfirm).toHaveBeenCalledWith("CommandOrControl+Shift+K");
  });

  it("cancels recording when clicking outside without saving", () => {
    const onConfirm = vi.fn();
    render(
      <div>
        <span data-testid="outside">Outside</span>
        <ShortcutRecorder value="CommandOrControl+Shift+G" onConfirm={onConfirm} />
      </div>
    );

    fireEvent.click(screen.getByText("Edit"));
    fireEvent.keyDown(window, { key: "m", ctrlKey: true });
    fireEvent.mouseDown(screen.getByTestId("outside"));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText("G")).toBeInTheDocument();
  });
});
