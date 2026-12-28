// Silly song names. They have nothing to do with the notes.

export function songTitle(): string {
  const ADJ  = ['Cosmic','Dizzy','Frozen','Glowing','Haunted','Jiggly','Lazy','Mega','Noodle','Puffy','Squishy','Tiny','Wiggly','Zesty','Bouncy','Chunky','Fluffy','Goofy','Lumpy','Wobbly'];
  const NOUN = ['Bloop','Bonk','Boop','Chomp','Clonk','Donk','Florp','Gloop','Honk','Mlem','Plonk','Skronk','Splat','Squonk','Thwump','Toot','Whump','Wonk','Zorp','Bworp'];
  const TYPE = ['Ballad','Banger','Ditty','Groove','Jam','March','Polka','Riff','Sonata','Theme','Tune','Waltz','Anthem','Lullaby','Opus'];
  const SUFF = ['','','','in Space','Forever','No. 7','Deluxe','Reprise','(Sad Version)','ft. Goose','for Piano','Extreme','2000'];
  const pick = <T>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  const title = `${pick(ADJ)} ${pick(NOUN)} ${pick(TYPE)}`;
  const suff  = pick(SUFF);
  return suff ? `${title} ${suff}` : title;
}
