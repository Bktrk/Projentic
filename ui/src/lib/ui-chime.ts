/** Short UI beep (tab open/close, phase change). */
export function playUiChime(freq = 880, ms = 0.12, gain = 0.04) {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.frequency.value = freq;
    g.gain.value = gain;
    o.start();
    o.stop(ctx.currentTime + ms);
  } catch {
    /* ignore */
  }
}
