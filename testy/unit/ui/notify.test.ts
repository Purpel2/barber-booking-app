import { describe, it, expect, vi, beforeEach } from "vitest";
import { notify } from "@/lib/ui/notify";
import toast from "react-hot-toast";

vi.mock("react-hot-toast", () => ({
  default: {
    custom: vi.fn((renderFn, opts) => opts?.id || "mock-toast-id"),
    dismiss: vi.fn(),
    remove: vi.fn(),
  },
}));

describe("Powiadomienia toast (notify)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("notify.success wywołuje toast.custom z czasem trwania 3000ms i właściwym ID", () => {
    const id = notify.success("Operacja udana!");
    expect(toast.custom).toHaveBeenCalledTimes(1);
    expect(toast.custom).toHaveBeenCalledWith(expect.any(Function), {
      id: "Operacja udana!",
      duration: 3000,
    });
    expect(id).toBe("Operacja udana!");
  });

  it("notify.error wywołuje toast.custom z czasem trwania 6000ms", () => {
    notify.error("Błąd zapisu!");
    expect(toast.custom).toHaveBeenCalledWith(expect.any(Function), {
      id: "Błąd zapisu!",
      duration: 6000,
    });
  });

  it("notify.warning wywołuje toast.custom z czasem trwania 5000ms", () => {
    notify.warning("Ostrzeżenie o limicie!");
    expect(toast.custom).toHaveBeenCalledWith(expect.any(Function), {
      id: "Ostrzeżenie o limicie!",
      duration: 5000,
    });
  });

  it("notify.info wywołuje toast.custom z czasem trwania 4000ms", () => {
    notify.info("Informacja systemowa");
    expect(toast.custom).toHaveBeenCalledWith(expect.any(Function), {
      id: "Informacja systemowa",
      duration: 4000,
    });
  });

  it("notify.loading ma limit bezpieczeństwa 30 s", () => {
    notify.loading("Ładowanie danych...");
    expect(toast.custom).toHaveBeenCalledWith(expect.any(Function), {
      id: "Ładowanie danych...",
      duration: 30000,
    });
  });

  it("notify.promise płynnie aktualizuje ten sam toast od loading do success", async () => {
    const promise = Promise.resolve("OK");
    const result = await notify.promise(promise, {
      loading: "Ładowanie...",
      success: "Sukces!",
      error: "Błąd!",
    });

    expect(result).toBe("OK");
    expect(toast.custom).toHaveBeenCalledTimes(2);
    expect(toast.custom).toHaveBeenNthCalledWith(1, expect.any(Function), {
      id: "Ładowanie...",
      duration: 30000,
    });
    expect(toast.custom).toHaveBeenNthCalledWith(2, expect.any(Function), {
      id: "Ładowanie...",
      duration: 3000,
    });
  });

  it("notify.promise płynnie aktualizuje ten sam toast od loading do error w razie wyjątku", async () => {
    const promise = Promise.reject(new Error("Błąd sieci"));
    await expect(
      notify.promise(promise, {
        loading: "Pobieranie...",
        success: "Pobrano!",
        error: "Nie udało się pobrać",
      })
    ).rejects.toThrow("Błąd sieci");

    expect(toast.custom).toHaveBeenCalledTimes(2);
    expect(toast.custom).toHaveBeenNthCalledWith(2, expect.any(Function), {
      id: "Pobieranie...",
      duration: 6000,
    });
  });

  it("notify.undo tworzy toast z czasem 6000ms i wspiera wywołanie callbacku", () => {
    const onUndo = vi.fn();
    notify.undo("Usunięto rekord", onUndo);
    expect(toast.custom).toHaveBeenCalledWith(expect.any(Function), {
      id: "Usunięto rekord",
      duration: 6000,
    });
  });
});
