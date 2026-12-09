"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Permission } from "@prisma/client";

const AdminViewerContext = createContext<{ permissions: Permission[] }>({ permissions: [] });

/** Udostępnia uprawnienia widza komponentom klienckim (np. DataGrid – przycisk eksportu). */
export function AdminViewerProvider({ permissions, children }: { permissions: Permission[]; children: ReactNode }) {
    return <AdminViewerContext.Provider value={{ permissions }}>{children}</AdminViewerContext.Provider>;
}

/** Czy widz ma uprawnienie (UI). Serwer i tak weryfikuje każdą akcję. */
export function useViewerCan(permission: Permission): boolean {
    return useContext(AdminViewerContext).permissions.includes(permission);
}
