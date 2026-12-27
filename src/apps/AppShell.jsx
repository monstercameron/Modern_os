import React from "react";
import { AppHeader } from "../components/AppHeader.jsx";

export function AppShell({ title, subtitle, actions, children }) {
  return (
    <div className="h-full w-full flex flex-col bg-white">
      <AppHeader title={title} subtitle={subtitle} actions={actions} />
      {/* The body scrolls, not the header: in a window it is the title bar. */}
      <div className="flex-1 min-h-0 overflow-auto p-3">{children}</div>
    </div>
  );
}
