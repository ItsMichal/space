import { Menu } from '@base-ui/react/menu';

type Opt = { id: string; label: string; href: string };
type Props = { metrics: Opt[]; units: Opt[]; m: string; u: string; joiner?: string };

/** "AI revenue in Costco Hot Dogs' Revenue", where both halves are menus of links to the other pre-rendered pages */
function Pick({ opts, current, name }: { opts: Opt[]; current: string; name: string }) {
  const cur = opts.find((o) => o.id === current) ?? opts[0];
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`${name}: ${cur.label}`}
        className="inline cursor-pointer rounded-[0.12em] text-left underline decoration-[0.06em] underline-offset-[0.14em] decoration-line hover:decoration-ink data-popup-open:decoration-ink"
      >
        {cur.label}
        <span aria-hidden="true" className="ml-[0.12em] inline-block align-[0.08em] text-[0.5em] text-muted">
          ▼
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={8} align="start" className="z-50 outline-none">
          <Menu.Popup className="min-w-48 origin-(--transform-origin) rounded-2xl border border-line bg-bg p-1 text-ink shadow-[0_16px_40px_-16px_rgb(0_0_0/0.25)] outline-none transition-[transform,opacity] data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            {opts.map((o) => (
              <Menu.LinkItem
                key={o.id}
                href={o.href}
                className="flex items-center justify-between gap-6 rounded-xl px-3 py-2.5 text-[16px] font-[550] tracking-[-0.01em] outline-none select-none data-highlighted:bg-soft"
              >
                {o.label}
                {o.id === cur.id && <span aria-hidden="true">✓</span>}
              </Menu.LinkItem>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export default function Switch({ metrics, units, m, u, joiner = 'in' }: Props) {
  return (
    <>
      <Pick opts={metrics} current={m} name="Measure" /> {joiner} <Pick opts={units} current={u} name="Counted in" />
    </>
  );
}
