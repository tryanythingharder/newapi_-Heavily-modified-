import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeName = "light" | "dark";

type ThemeStore = {
    theme: ThemeName;
    hasPreference: boolean;
    /** Theme pushed by a trusted same-origin host; never persisted as a local preference. */
    hostTheme: ThemeName | null;
    setTheme: (theme: ThemeName) => void;
    setHostTheme: (theme: ThemeName | null) => void;
};

type StudioThemeState = Pick<ThemeStore, "theme" | "hasPreference"> & { hostTheme?: ThemeName | null };

export function studioTheme(state: StudioThemeState) {
    if (state.hostTheme) return state.hostTheme;
    return state.hasPreference ? state.theme : "light";
}

export const useThemeStore = create<ThemeStore>()(
    persist(
        (set) => ({
            theme: "light",
            hasPreference: false,
            hostTheme: null,
            setTheme: (theme) => set({ theme, hasPreference: true, hostTheme: null }),
            setHostTheme: (hostTheme) => set({ hostTheme }),
        }),
        {
            // v3 stores whether the visitor actually chose a theme. Older v2 keys
            // only stored the value and could not distinguish a choice from a default.
            name: "infinite-canvas:theme_preference_v3",
            partialize: ({ theme, hasPreference }) => ({ theme, hasPreference }),
            merge: (saved, initial) => {
                const value = saved as { theme?: unknown; hasPreference?: unknown } | null;
                return value?.hasPreference === true && (value.theme === "dark" || value.theme === "light")
                    ? { ...initial, theme: value.theme, hasPreference: true }
                    : initial;
            },
        },
    ),
);
