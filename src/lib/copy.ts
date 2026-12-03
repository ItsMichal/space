import { pace, x, type Company } from './glizzy.ts';

/** The one sentence a comparison page (and its card) says. Shared by the pages and the image generator. */
export function headline(c: Company): { line: string; sub: string } {
  const p = pace(c.mult);
  if (c.revenue === 0) return { line: `${c.name} has yet to sell a single hot dog's worth.`, sub: 'Zero revenue. The hot dog wins by default.' };
  if (c.mult < 1)
    return {
      line: `The Costco hot dog out-earns ${c.name} ${x(1 / c.mult)}.`,
      sub: `It takes ${c.name} ${p.value} ${p.unit} to make what the hot dog makes in one.`,
    };
  return {
    line: `${c.name} makes ${x(c.mult)} the Costco hot dog.`,
    sub: `It earns a year of hot dog money every ${p.value} ${p.unit}.`,
  };
}
