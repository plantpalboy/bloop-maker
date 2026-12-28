// Small silly things that react when you poke them.

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const WOOFS = ['Boop!', 'Woof!', 'That tickles!', 'More noise!', 'Again!', 'I wrote that one. Mostly.', 'Bonk!', 'Good song. Good human.'];
let lastWoof = -1;

/** Something short for the dog to say, never the same thing twice in a row. */
export function woof(): string {
  lastWoof = (lastWoof + 1 + Math.floor(Math.random() * (WOOFS.length - 1))) % WOOFS.length;
  return WOOFS[lastWoof];
}

/** Make anything jump once. */
export function jump(el: Element) {
  if (calm()) return;
  el.animate([{ transform: 'none' }, { transform: 'translateY(-14px) rotate(-10deg)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}

/** Coins fall over the whole screen, then clean up after themselves. */
export function coinRain(count: number) {
  if (calm()) return;
  const sky = document.createElement('div');
  sky.className = 'coin-rain';
  sky.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const coin = document.createElement('i');
    coin.style.left = `${Math.random() * 100}%`;
    coin.style.animationDelay = `${Math.random() * 0.7}s`;
    sky.append(coin);
  }
  document.body.append(sky);
  setTimeout(() => sky.remove(), 2400);
}
