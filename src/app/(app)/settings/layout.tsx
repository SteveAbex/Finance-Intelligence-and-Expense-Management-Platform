import { SettingsNav } from "../nav";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <aside className="md:w-52 md:shrink-0"><SettingsNav /></aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
