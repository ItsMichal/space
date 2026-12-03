import { Autocomplete } from '@base-ui/react/autocomplete';

type Item = { slug: string; name: string; n: string };

const go = (slug: string) => {
  window.location.href = `/vs/${slug}/`;
};

export default function Search({ items }: { items: Item[] }) {
  return (
    <Autocomplete.Root items={items} itemToStringValue={(i: Item) => i.name} autoHighlight>
      <label className="relative block w-[min(13rem,48vw)]">
        <span className="sr-only">Search AI companies</span>
        <Autocomplete.Input
          placeholder="Search"
          className="h-9 w-full rounded-full bg-soft px-4 text-[14px] text-ink outline-none placeholder:text-muted focus-visible:outline-none focus:ring-1 focus:ring-ink any-pointer-coarse:text-[16px]"
        />
      </label>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={6} align="end" className="z-50 outline-none">
          <Autocomplete.Popup className="w-[min(18rem,var(--available-width))] overflow-hidden rounded-2xl border border-line bg-bg text-ink shadow-[0_16px_40px_-16px_rgb(0_0_0/0.2)]">
            <Autocomplete.Empty>
              <div className="px-4 py-3 text-[13px] text-muted">Nothing here.</div>
            </Autocomplete.Empty>
            <Autocomplete.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(item: Item) => (
                <Autocomplete.Item
                  key={item.slug}
                  value={item}
                  onClick={() => go(item.slug)}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-[14px] outline-none select-none data-highlighted:bg-ink data-highlighted:text-bg"
                >
                  <span className="truncate">{item.name}</span>
                  <span className="num shrink-0 text-[12px] opacity-70">{item.n} 🌭</span>
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
