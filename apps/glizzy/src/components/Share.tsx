import { Button } from '@base-ui/react/button';
import { useState } from 'react';

type Props = { url: string; image: string; file: string; text: string };

/** One button: shares the watermarked card as an image where the platform allows it, else the link, else downloads the image. */
export default function Share({ url, image, file, text }: Props) {
  const [busy, setBusy] = useState(false);

  async function share() {
    setBusy(true);
    try {
      const blob = await (await fetch(image)).blob();
      const f = new File([blob], file, { type: 'image/png' });
      if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f], text: `${text} ${url}` });
      if (navigator.share) return await navigator.share({ url, text });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      /* share sheet closed */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      onClick={share}
      disabled={busy}
      className="inline-flex h-12 items-center rounded-full bg-ink px-7 text-[15px] font-[650] text-bg transition-transform active:scale-[0.97] disabled:opacity-60"
    >
      Share
    </Button>
  );
}
