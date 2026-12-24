// The characters that have no look of their own yet, and whose look each borrows until slice 4 of
// docs/milestones/m3.md draws theirs. It imports nothing, for the tests of the content read it too.
export const STAND_INS: Readonly<Record<string, string>> = {
  'goblin-archer': 'goblin-skirmisher',
  'orc-warrior': 'goblin-skirmisher',
  'orc-brute': 'goblin-skirmisher',
};
