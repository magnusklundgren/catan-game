// The game used to be called Holm. Carries over what a browser saved then, so nobody loses their seat.
for (const key of ['token', 'name', 'lang', 'muted']) {
  const kept = localStorage.getItem(`holm-${key}`);
  if (kept === null) continue;
  if (localStorage.getItem(`sheepville-${key}`) === null) localStorage.setItem(`sheepville-${key}`, kept);
  localStorage.removeItem(`holm-${key}`);
}
