type Poster = { title: string; price: string; unit: string; invitation: string };

const scriptFonts = { en: "Anek Latin Variable", hi: "Anek Devanagari Variable", te: "Anek Telugu Variable" };

export async function makePoster(canvas: HTMLCanvasElement, language: keyof typeof scriptFonts, poster: Poster, signal: AbortSignal) {
  const font = scriptFonts[language];
  if (typeof document.fonts?.load === "function") {
    await Promise.allSettled([document.fonts.load(`700 84px "${font}"`, poster.title)]);
  }
  if (signal.aborted) return false;
  const context = canvas.getContext("2d");
  if (!context) return false;
  canvas.width = 1024;
  canvas.height = 720;
  context.fillStyle = "#faf8f3";
  context.fillRect(0, 0, 1024, 720);
  context.fillStyle = "#0e5e56";
  context.fillRect(0, 0, 1024, 20);
  context.fillRect(88, 540, 848, 1);
  context.fillStyle = "#222920";
  context.textBaseline = "middle";
  context.font = `700 84px "${font}", system-ui, sans-serif`;
  context.fillText(poster.title, 88, 206, 848);
  context.fillStyle = "#0e5e56";
  context.font = `700 104px "${font}", system-ui, sans-serif`;
  context.fillText(poster.price, 88, 386, 848);
  context.fillStyle = "#222920";
  context.font = `600 42px "${font}", system-ui, sans-serif`;
  if (poster.unit) context.fillText(poster.unit, 88, 490, 848);
  context.fillText(poster.invitation, 88, 610, 848);
  return true;
}
