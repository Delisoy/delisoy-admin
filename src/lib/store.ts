"use client";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { seedWorkspace, workspaceSchema, type Workspace } from "./workspace";

type Store = {
  workspace: Workspace;
  ready: boolean;
  storageError: string;
  setReady: () => void;
  save: (workspace: Workspace) => void;
};
export const useWorkspace = create<Store>()(
  persist(
    (set) => ({
      workspace: seedWorkspace(),
      ready: false,
      storageError: "",
      setReady: () => set({ ready: true }),
      save: (workspace) => {
        const validated = workspaceSchema.parse(workspace);
        // Write before updating state: quota failures must not discard saved data.
        localStorage.setItem(
          "delisoy-admin-demo-v1",
          JSON.stringify({ state: { workspace: validated }, version: 0 }),
        );
        set({ workspace: validated });
      },
    }),
    {
      name: "delisoy-admin-demo-v1",
      skipHydration: true,
      storage: createJSONStorage(() => ({
        getItem: (name) => localStorage.getItem(name),
        setItem: (name, value) => {
          try {
            localStorage.setItem(name, value);
          } catch {
            /* The save preflight surfaces write failures without recursive persistence. */
          }
        },
        removeItem: (name) => localStorage.removeItem(name),
      })),
      partialize: ({ workspace }) => ({ workspace }),
      merge: (persisted, current) => {
        const parsed = workspaceSchema.safeParse(
          (persisted as { workspace?: unknown } | undefined)?.workspace,
        );
        return parsed.success
          ? { ...current, workspace: parsed.data }
          : {
              ...current,
              storageError: persisted
                ? "Saved demo data could not be loaded. It has not been overwritten. Export or inspect browser storage before making changes."
                : "",
            };
      },
      onRehydrateStorage: () => (_state, error) => {
        if (error)
          useWorkspace.setState({
            storageError:
              "Saved data could not be read. Changes may not survive a refresh.",
          });
        useWorkspace.setState({ ready: true });
      },
    },
  ),
);
