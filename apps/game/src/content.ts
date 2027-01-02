// The one typed door to content/. No engine here.
import arrow from '@mastema/content/ammunition/arrow.json';
import bolt from '@mastema/content/ammunition/bolt.json';
import calibration from '@mastema/content/atmospheres/calibration.json';
import catacomb from '@mastema/content/atmospheres/catacomb.json';
import mine from '@mastema/content/atmospheres/mine.json';
import plain from '@mastema/content/atmospheres/plain.json';
import barrel from '@mastema/content/burnables/barrel.json';
import crate from '@mastema/content/burnables/crate.json';
import door from '@mastema/content/burnables/door.json';
import oil from '@mastema/content/burnables/oil.json';
import modelsCamera from '@mastema/content/cameras/models.json';
import standardCamera from '@mastema/content/cameras/standard.json';
import goblinArcher from '@mastema/content/characters/goblin-archer.json';
import goblinSkirmisher from '@mastema/content/characters/goblin-skirmisher.json';
import hunter from '@mastema/content/characters/hunter.json';
import orcBrute from '@mastema/content/characters/orc-brute.json';
import orcWarrior from '@mastema/content/characters/orc-warrior.json';
import rogue from '@mastema/content/characters/rogue.json';
import warrior from '@mastema/content/characters/warrior.json';
import combatRules from '@mastema/content/combat/rules.json';
import catacombs from '@mastema/content/dungeons/catacombs.json';
import armWound from '@mastema/content/effects/arm-wound.json';
import bleeding from '@mastema/content/effects/bleeding.json';
import blinded from '@mastema/content/effects/blinded.json';
import burning from '@mastema/content/effects/burning.json';
import headWound from '@mastema/content/effects/head-wound.json';
import holdGroundEffect from '@mastema/content/effects/hold-ground.json';
import legWound from '@mastema/content/effects/leg-wound.json';
import litArrow from '@mastema/content/effects/lit-arrow.json';
import owlsEyes from '@mastema/content/effects/owls-eyes.json';
import poison from '@mastema/content/effects/poison.json';
import stoneskin from '@mastema/content/effects/stoneskin.json';
import swiftness from '@mastema/content/effects/swiftness.json';
import venom from '@mastema/content/effects/venom.json';
import feelStandard from '@mastema/content/feel/standard.json';
import ambush from '@mastema/content/fights/ambush.json';
import doorsFight from '@mastema/content/fights/doors.json';
import lair from '@mastema/content/fights/lair.json';
import lineUp from '@mastema/content/fights/line-up.json';
import orcBruteFight from '@mastema/content/fights/orc-brute.json';
import orcWarriorFight from '@mastema/content/fights/orc-warrior.json';
import skirmisherAndArcher from '@mastema/content/fights/skirmisher-and-archer.json';
import threeSkirmishers from '@mastema/content/fights/three-skirmishers.json';
import torchOneGoblin from '@mastema/content/fights/torch-one-goblin.json';
import torchSkirmisherAndArcher from '@mastema/content/fights/torch-skirmisher-and-archer.json';
import torchTwoSkirmishers from '@mastema/content/fights/torch-two-skirmishers.json';
import twoSkirmishers from '@mastema/content/fights/two-skirmishers.json';
import twoSkirmishersAndArcher from '@mastema/content/fights/two-skirmishers-and-archer.json';
import warband from '@mastema/content/fights/warband.json';
import watchOneGoblinAcross from '@mastema/content/fights/watch-one-goblin-across.json';
import watchTwoGoblinsAway from '@mastema/content/fights/watch-two-goblins-away.json';
import watchTwoGoblinsAcross from '@mastema/content/fights/watch-two-goblins-across.json';
import watchThreeGoblinsAway from '@mastema/content/fights/watch-three-goblins-away.json';
import watchThreeGoblinsAcross from '@mastema/content/fights/watch-three-goblins-across.json';
import watchOrcWarriorAway from '@mastema/content/fights/watch-orc-warrior-away.json';
import watchOrcWarriorAcross from '@mastema/content/fights/watch-orc-warrior-across.json';
import watchOrcBruteAway from '@mastema/content/fights/watch-orc-brute-away.json';
import watchOrcBruteAcross from '@mastema/content/fights/watch-orc-brute-across.json';
import watchTorchTwoGoblinsAway from '@mastema/content/fights/watch-torch-two-goblins-away.json';
import watchTorchTwoGoblinsAcross from '@mastema/content/fights/watch-torch-two-goblins-across.json';
import groupRules from '@mastema/content/groups/rules.json';
import elixirOfOwlsEyes from '@mastema/content/items/elixir-of-owls-eyes.json';
import elixirOfStoneskin from '@mastema/content/items/elixir-of-stoneskin.json';
import elixirOfSwiftness from '@mastema/content/items/elixir-of-swiftness.json';
import axe from '@mastema/content/items/axe.json';
import healingPotion from '@mastema/content/items/healing-potion.json';
import oilFlask from '@mastema/content/items/oil-flask.json';
import easy from '@mastema/content/levels/easy.json';
import hard from '@mastema/content/levels/hard.json';
import normal from '@mastema/content/levels/normal.json';
import bodyFire from '@mastema/content/light-sources/body-fire.json';
import woodFire from '@mastema/content/light-sources/wood-fire.json';
import oilFire from '@mastema/content/light-sources/oil-fire.json';
import brazier from '@mastema/content/light-sources/brazier.json';
import fungus from '@mastema/content/light-sources/fungus.json';
import pyre from '@mastema/content/light-sources/pyre.json';
import rune from '@mastema/content/light-sources/rune.json';
import shaft from '@mastema/content/light-sources/shaft.json';
import torch from '@mastema/content/light-sources/torch.json';
import daylight from '@mastema/content/light-sources/daylight.json';
import lantern from '@mastema/content/light-sources/lantern.json';
import lamp from '@mastema/content/light-sources/lamp.json';
import ash from '@mastema/content/materials/ash.json';
import blocks from '@mastema/content/materials/blocks.json';
import bone from '@mastema/content/materials/bone.json';
import brick from '@mastema/content/materials/brick.json';
import coal from '@mastema/content/materials/coal.json';
import coldAsh from '@mastema/content/materials/cold-ash.json';
import darkSteel from '@mastema/content/materials/dark-steel.json';
import dressed from '@mastema/content/materials/dressed.json';
import flaskGlass from '@mastema/content/materials/flask-glass.json';
import flags from '@mastema/content/materials/flags.json';
import iron from '@mastema/content/materials/iron.json';
import oilClay from '@mastema/content/materials/oil-clay.json';
import phialAmber from '@mastema/content/materials/phial-amber.json';
import phialGreen from '@mastema/content/materials/phial-green.json';
import phialSlate from '@mastema/content/materials/phial-slate.json';
import pier from '@mastema/content/materials/pier.json';
import props from '@mastema/content/materials/props.json';
import silk from '@mastema/content/materials/silk.json';
import silkShade from '@mastema/content/materials/silk-shade.json';
import silkSheet from '@mastema/content/materials/silk-sheet.json';
import steel from '@mastema/content/materials/steel.json';
import wood from '@mastema/content/materials/wood.json';
import worn from '@mastema/content/materials/worn.json';
import rockMaterial from '@mastema/content/materials/rock.json';
import rockDeepMaterial from '@mastema/content/materials/rock-deep.json';
import rockOchreMaterial from '@mastema/content/materials/rock-ochre.json';
import rockTopMaterial from '@mastema/content/materials/rock-top.json';
import rockFloorMaterial from '@mastema/content/materials/rock-floor.json';
import earthMaterial from '@mastema/content/materials/earth.json';
import earthDampMaterial from '@mastema/content/materials/earth-damp.json';
import timberMaterial from '@mastema/content/materials/timber.json';
import timberOldMaterial from '@mastema/content/materials/timber-old.json';
import timberEndMaterial from '@mastema/content/materials/timber-end.json';
import railMaterial from '@mastema/content/materials/rail.json';
import rustMaterial from '@mastema/content/materials/rust.json';
import oreMaterial from '@mastema/content/materials/ore.json';
import archerLook from '@mastema/content/looks/goblin-archer.json';
import goblinLook from '@mastema/content/looks/goblin-skirmisher.json';
import hunterLook from '@mastema/content/looks/hunter.json';
import bruteLook from '@mastema/content/looks/orc-brute.json';
import orcLook from '@mastema/content/looks/orc-warrior.json';
import rogueLook from '@mastema/content/looks/rogue.json';
import warriorLook from '@mastema/content/looks/warrior.json';
import averagePlayer from '@mastema/content/personalities/average-player.json';
import averageHunter from '@mastema/content/personalities/average-hunter.json';
import averageRogue from '@mastema/content/personalities/average-rogue.json';
import lateHunter from '@mastema/content/personalities/late-hunter.json';
import lateRogue from '@mastema/content/personalities/late-rogue.json';
import archerPersonality from '@mastema/content/personalities/goblin-archer.json';
import goblinPersonality from '@mastema/content/personalities/goblin-skirmisher.json';
import brutePersonality from '@mastema/content/personalities/orc-brute.json';
import orcPersonality from '@mastema/content/personalities/orc-warrior.json';
import trainingDummy from '@mastema/content/personalities/training-dummy.json';
import bier from '@mastema/content/pieces/bier.json';
import bones from '@mastema/content/pieces/bones.json';
import brazierPiece from '@mastema/content/pieces/brazier.json';
import cindersA from '@mastema/content/pieces/cinders-a.json';
import charredHeap from '@mastema/content/pieces/charred-heap.json';
import cindersB from '@mastema/content/pieces/cinders-b.json';
import cobwebCorner from '@mastema/content/pieces/cobweb-corner.json';
import cobwebPiers from '@mastema/content/pieces/cobweb-piers.json';
import cobwebSpan from '@mastema/content/pieces/cobweb-span.json';
import crateBox from '@mastema/content/pieces/crate.json';
import doorLeaf from '@mastema/content/pieces/door-leaf.json';
import fireBasket from '@mastema/content/pieces/fire-basket.json';
import axePiece from '@mastema/content/pieces/axe.json';
import flask from '@mastema/content/pieces/flask.json';
import floorEdge from '@mastema/content/pieces/floor-edge.json';
import floorSlabA from '@mastema/content/pieces/floor-slab-a.json';
import floorSlabB from '@mastema/content/pieces/floor-slab-b.json';
import floorSlabC from '@mastema/content/pieces/floor-slab-c.json';
import gate from '@mastema/content/pieces/gate.json';
import kaykitBarrel from '@mastema/content/pieces/kaykit-barrel.json';
import kaykitCandles from '@mastema/content/pieces/kaykit-candles.json';
import kaykitFloor from '@mastema/content/pieces/kaykit-floor.json';
import kaykitGate from '@mastema/content/pieces/kaykit-gate.json';
import kaykitPillar from '@mastema/content/pieces/kaykit-pillar.json';
import kaykitRubble from '@mastema/content/pieces/kaykit-rubble.json';
import kaykitTorch from '@mastema/content/pieces/kaykit-torch.json';
import kaykitWall from '@mastema/content/pieces/kaykit-wall.json';
import ledgerA from '@mastema/content/pieces/ledger-a.json';
import ledgerB from '@mastema/content/pieces/ledger-b.json';
import ledgerC from '@mastema/content/pieces/ledger-c.json';
import rockWallAPiece from '@mastema/content/pieces/rock-wall-a.json';
import rockWallBPiece from '@mastema/content/pieces/rock-wall-b.json';
import rockWallCPiece from '@mastema/content/pieces/rock-wall-c.json';
import rockPillarPiece from '@mastema/content/pieces/rock-pillar.json';
import rockLowAPiece from '@mastema/content/pieces/rock-low-a.json';
import rockLowBPiece from '@mastema/content/pieces/rock-low-b.json';
import rockLowCPiece from '@mastema/content/pieces/rock-low-c.json';
import rockScreeAPiece from '@mastema/content/pieces/rock-scree-a.json';
import rockScreeBPiece from '@mastema/content/pieces/rock-scree-b.json';
import rockBoulderPiece from '@mastema/content/pieces/rock-boulder.json';
import oreHeapPiece from '@mastema/content/pieces/ore-heap.json';
import mineFloorAPiece from '@mastema/content/pieces/mine-floor-a.json';
import mineFloorBPiece from '@mastema/content/pieces/mine-floor-b.json';
import mineFloorCPiece from '@mastema/content/pieces/mine-floor-c.json';
import mineFramePiece from '@mastema/content/pieces/mine-frame.json';
import mineFrameNarrowPiece from '@mastema/content/pieces/mine-frame-narrow.json';
import minePropPiece from '@mastema/content/pieces/mine-prop.json';
import mineRailPiece from '@mastema/content/pieces/mine-rail.json';
import mineRailEndPiece from '@mastema/content/pieces/mine-rail-end.json';
import mineCartPiece from '@mastema/content/pieces/mine-cart.json';
import mineCartTippedPiece from '@mastema/content/pieces/mine-cart-tipped.json';
import mineBoardsPiece from '@mastema/content/pieces/mine-boards.json';
import mineToolsPiece from '@mastema/content/pieces/mine-tools.json';
import niche from '@mastema/content/pieces/niche.json';
import oilFlaskPiece from '@mastema/content/pieces/oil-flask.json';
import phialOwlsEyes from '@mastema/content/pieces/phial-owls-eyes.json';
import phialStoneskin from '@mastema/content/pieces/phial-stoneskin.json';
import phialSwiftness from '@mastema/content/pieces/phial-swiftness.json';
import pierA from '@mastema/content/pieces/pier-a.json';
import pierArchA from '@mastema/content/pieces/pier-arch-a.json';
import pierArchB from '@mastema/content/pieces/pier-arch-b.json';
import pierB from '@mastema/content/pieces/pier-b.json';
import pierBroken from '@mastema/content/pieces/pier-broken.json';
import pierFallen from '@mastema/content/pieces/pier-fallen.json';
import pierStump from '@mastema/content/pieces/pier-stump.json';
import pyreBed from '@mastema/content/pieces/pyre-bed.json';
import reliquary from '@mastema/content/pieces/reliquary.json';
import rubbleA from '@mastema/content/pieces/rubble-a.json';
import rubbleB from '@mastema/content/pieces/rubble-b.json';
import sarcophagusA from '@mastema/content/pieces/sarcophagus-a.json';
import sarcophagusB from '@mastema/content/pieces/sarcophagus-b.json';
import skulls from '@mastema/content/pieces/skulls.json';
import stairDown from '@mastema/content/pieces/stair-down.json';
import stairFlight1 from '@mastema/content/pieces/stair-flight-1.json';
import stairFlight2 from '@mastema/content/pieces/stair-flight-2.json';
import stairFlight3 from '@mastema/content/pieces/stair-flight-3.json';
import stairFlight4 from '@mastema/content/pieces/stair-flight-4.json';
import stairHead from '@mastema/content/pieces/stair-head.json';
import steps from '@mastema/content/pieces/steps.json';
import storeyCorner from '@mastema/content/pieces/storey-corner.json';
import storeyLoculus from '@mastema/content/pieces/storey-loculus.json';
import storeyLowA from '@mastema/content/pieces/storey-low-a.json';
import storeyLowB from '@mastema/content/pieces/storey-low-b.json';
import storeyLowCorner from '@mastema/content/pieces/storey-low-corner.json';
import storeyWallA from '@mastema/content/pieces/storey-wall-a.json';
import storeyWallB from '@mastema/content/pieces/storey-wall-b.json';
import storeyWallC from '@mastema/content/pieces/storey-wall-c.json';
import tombOpen from '@mastema/content/pieces/tomb-open.json';
import tomb from '@mastema/content/pieces/tomb.json';
import wallA from '@mastema/content/pieces/wall-a.json';
import wallB from '@mastema/content/pieces/wall-b.json';
import wallC from '@mastema/content/pieces/wall-c.json';
import wallLowA from '@mastema/content/pieces/wall-low-a.json';
import wallLowB from '@mastema/content/pieces/wall-low-b.json';
import wallLowC from '@mastema/content/pieces/wall-low-c.json';
import wallRuin from '@mastema/content/pieces/wall-ruin.json';
import webBrazier from '@mastema/content/pieces/web-brazier.json';
import webChest from '@mastema/content/pieces/web-chest.json';
import webHalf from '@mastema/content/pieces/web-half.json';
import webWall from '@mastema/content/pieces/web-wall.json';
import wellGrate from '@mastema/content/pieces/well-grate.json';
import bay from '@mastema/content/rooms/bay.json';
import catacombRoom from '@mastema/content/rooms/catacomb.json';
import cutRoom from '@mastema/content/rooms/cut.json';
import doorsRoom from '@mastema/content/rooms/doors.json';
import duel from '@mastema/content/rooms/duel.json';
import fade from '@mastema/content/rooms/fade.json';
import fireRoom from '@mastema/content/rooms/fire.json';
import heights from '@mastema/content/rooms/heights.json';
import lightKinds from '@mastema/content/rooms/light-kinds.json';
import mineRoom from '@mastema/content/rooms/mine.json';
import modelsRoom from '@mastema/content/rooms/models.json';
import practice from '@mastema/content/rooms/practice.json';
import storey from '@mastema/content/rooms/storey.json';
import torchRoom from '@mastema/content/rooms/torch-room.json';
import watchRoom from '@mastema/content/rooms/watch.json';
import webRoom from '@mastema/content/rooms/web.json';
import sensesRules from '@mastema/content/senses/rules.json';
import aimedShot from '@mastema/content/skills/aimed-shot.json';
import backstab from '@mastema/content/skills/backstab.json';
import chop from '@mastema/content/skills/chop.json';
import hamstring from '@mastema/content/skills/hamstring.json';
import sunder from '@mastema/content/skills/sunder.json';
import bandage from '@mastema/content/skills/bandage.json';
import bruteBackhand from '@mastema/content/skills/brute-backhand.json';
import bruteSlam from '@mastema/content/skills/brute-slam.json';
import bruteSweep from '@mastema/content/skills/brute-sweep.json';
import cleave from '@mastema/content/skills/cleave.json';
import cripplingBolt from '@mastema/content/skills/crippling-bolt.json';
import goblinLunge from '@mastema/content/skills/goblin-lunge.json';
import goblinShot from '@mastema/content/skills/goblin-shot.json';
import goblinShout from '@mastema/content/skills/goblin-shout.json';
import goblinStab from '@mastema/content/skills/goblin-stab.json';
import holdGround from '@mastema/content/skills/hold-ground.json';
import kick from '@mastema/content/skills/kick.json';
import knife from '@mastema/content/skills/knife.json';
import orcHew from '@mastema/content/skills/orc-hew.json';
import orcRoar from '@mastema/content/skills/orc-roar.json';
import orcShieldPunch from '@mastema/content/skills/orc-shield-punch.json';
import overheadSmash from '@mastema/content/skills/overhead-smash.json';
import poisonedBlade from '@mastema/content/skills/poisoned-blade.json';
import quickShot from '@mastema/content/skills/quick-shot.json';
import shieldBash from '@mastema/content/skills/shield-bash.json';
import snuff from '@mastema/content/skills/snuff.json';
import stab from '@mastema/content/skills/stab.json';
import throwSand from '@mastema/content/skills/throw-sand.json';
import whirlwind from '@mastema/content/skills/whirlwind.json';
import chapel from '@mastema/content/templates/chapel.json';
import charnelPit from '@mastema/content/templates/charnel-pit.json';
import collapse from '@mastema/content/templates/collapse.json';
import corridorX from '@mastema/content/templates/corridor-x.json';
import corridorZ from '@mastema/content/templates/corridor-z.json';
import cryptChamber from '@mastema/content/templates/crypt-chamber.json';
import cryptCrossing from '@mastema/content/templates/crypt-crossing.json';
import cryptEntrance from '@mastema/content/templates/crypt-entrance.json';
import cryptExit from '@mastema/content/templates/crypt-exit.json';
import cryptHall from '@mastema/content/templates/crypt-hall.json';
import cryptSide from '@mastema/content/templates/crypt-side.json';
import cryptStairX from '@mastema/content/templates/crypt-stair-x.json';
import cryptStairZ from '@mastema/content/templates/crypt-stair-z.json';
import galleryHall from '@mastema/content/templates/gallery-hall.json';
import nave from '@mastema/content/templates/nave.json';
import ossuary from '@mastema/content/templates/ossuary.json';
import vault from '@mastema/content/templates/vault.json';
import type {
  Ammunition,
  Atmosphere,
  Burnable,
  Camera,
  Character,
  CombatRules,
  DungeonKind,
  Effect,
  Feel,
  Fight,
  GroupRules,
  Item,
  Level,
  LightSource,
  Material,
  Look,
  Personality,
  Piece,
  Room,
  SensesRules,
  Skill,
  Template,
} from '@mastema/contracts';

/** The content of one kind, by id. */
export type Table<T> = Readonly<Record<string, T>>;

function byId<T extends { readonly id: string }>(items: readonly T[]): Table<T> {
  return Object.fromEntries(items.map((item) => [item.id, item]));
}

/** What the table holds under the id. It throws for an id that content does not have. */
export function entry<T>(table: Table<T>, id: string): T {
  const found = Object.hasOwn(table, id) ? table[id] : undefined;
  if (found === undefined) throw new Error(`content/ has no '${id}'`);
  return found;
}

// `make check` validates every file in content/ against its schema, so a cast is enough where the
// compiler reads a plain string for a name. Elsewhere `satisfies` lets it check the shape itself.
export const AMMUNITION = byId([arrow as Ammunition, bolt as Ammunition]);
export const ATMOSPHERES = byId([
  calibration as Atmosphere,
  catacomb as Atmosphere,
  mine as Atmosphere,
  plain as Atmosphere,
]);
export const CAMERAS = byId([standardCamera satisfies Camera, modelsCamera satisfies Camera]);
export const CHARACTERS = byId([
  warrior as Character,
  rogue as Character,
  hunter as Character,
  goblinSkirmisher as Character,
  goblinArcher as Character,
  orcWarrior as Character,
  orcBrute as Character,
]);
export const COMBAT_RULES = byId([combatRules satisfies CombatRules]);
export const DUNGEONS = byId([catacombs as DungeonKind]);
export const EFFECTS = byId([
  bleeding,
  poison,
  legWound,
  armWound,
  headWound,
  holdGroundEffect,
  burning,
  venom,
  blinded,
  owlsEyes,
  stoneskin,
  swiftness,
  litArrow,
] satisfies Effect[]);
export const FEEL = byId([feelStandard as Feel]);
export const FIGHTS = byId([
  twoSkirmishers as Fight,
  threeSkirmishers as Fight,
  skirmisherAndArcher as Fight,
  twoSkirmishersAndArcher as Fight,
  orcWarriorFight as Fight,
  orcBruteFight as Fight,
  warband as Fight,
  lair as Fight,
  lineUp as Fight,
  ambush as Fight,
  doorsFight as Fight,
  watchOneGoblinAcross as Fight,
  watchTwoGoblinsAway as Fight,
  watchTwoGoblinsAcross as Fight,
  watchThreeGoblinsAway as Fight,
  watchThreeGoblinsAcross as Fight,
  watchOrcWarriorAway as Fight,
  watchOrcWarriorAcross as Fight,
  watchOrcBruteAway as Fight,
  watchOrcBruteAcross as Fight,
  torchOneGoblin as Fight,
  torchTwoSkirmishers as Fight,
  torchSkirmisherAndArcher as Fight,
  watchTorchTwoGoblinsAway as Fight,
  watchTorchTwoGoblinsAcross as Fight,
]);
export const GROUP_RULES = byId([groupRules satisfies GroupRules]);
export const ITEMS = byId([
  elixirOfOwlsEyes as Item,
  elixirOfStoneskin as Item,
  elixirOfSwiftness as Item,
  healingPotion as Item,
  // A hand keeps an item by its place here. What is thrown is never kept by one, so it may follow.
  axe as Item,
  oilFlask as Item,
]);
/** The item that the key of the oil throws. */
export const OIL = oilFlask.id;
/** The item that the key of the potion asks for. */
export const POTION = healingPotion.id;
/** What the key of the elixir asks for while he carries none, to be told that he has none. */
export const ELIXIR = elixirOfOwlsEyes.id;
/** What the key of the weapon asks for while he carries none, to be told that he has none. */
export const WEAPON = axe.id;
export const LEVELS = byId([easy as Level, normal as Level, hard as Level]);
export const LIGHT_SOURCES = byId([
  torch as LightSource,
  lantern as LightSource,
  brazier as LightSource,
  pyre as LightSource,
  bodyFire as LightSource,
  woodFire as LightSource,
  oilFire as LightSource,
  shaft as LightSource,
  fungus as LightSource,
  rune as LightSource,
  lamp as LightSource,
  daylight as LightSource,
]);
export const MATERIALS = byId([
  rockMaterial as Material,
  rockDeepMaterial as Material,
  rockOchreMaterial as Material,
  rockTopMaterial as Material,
  rockFloorMaterial as Material,
  earthMaterial as Material,
  earthDampMaterial as Material,
  timberMaterial as Material,
  timberOldMaterial as Material,
  timberEndMaterial as Material,
  railMaterial as Material,
  rustMaterial as Material,
  oreMaterial as Material,
  ash as Material,
  blocks as Material,
  bone as Material,
  brick as Material,
  coal as Material,
  coldAsh as Material,
  darkSteel as Material,
  dressed as Material,
  flags as Material,
  flaskGlass as Material,
  iron as Material,
  oilClay as Material,
  phialAmber as Material,
  phialGreen as Material,
  phialSlate as Material,
  pier as Material,
  props as Material,
  silk as Material,
  silkShade as Material,
  silkSheet as Material,
  steel as Material,
  wood as Material,
  worn as Material,
]);
/** A look may leave a list empty. The compiler takes that for a list of nothing, and refuses a cast. */
const asLook = (look: unknown): Look => look as Look;
/** By the id of the character. */
export const LOOKS = byId([
  asLook(warriorLook),
  asLook(rogueLook),
  asLook(hunterLook),
  asLook(goblinLook),
  asLook(archerLook),
  asLook(orcLook),
  asLook(bruteLook),
]);
export const PERSONALITIES = byId([
  goblinPersonality as Personality,
  archerPersonality as Personality,
  orcPersonality as Personality,
  brutePersonality as Personality,
  averagePlayer as Personality,
  averageRogue as Personality,
  averageHunter as Personality,
  lateHunter as Personality,
  lateRogue as Personality,
  trainingDummy as Personality,
]);
/** The kinds of things that burn. */
export const BURNABLES = byId([
  barrel satisfies Burnable,
  crate satisfies Burnable,
  door satisfies Burnable,
  oil satisfies Burnable,
]);
export const PIECES = byId([
  rockWallAPiece,
  rockWallBPiece,
  rockWallCPiece,
  rockPillarPiece,
  rockLowAPiece,
  rockLowBPiece,
  rockLowCPiece,
  rockScreeAPiece,
  rockScreeBPiece,
  rockBoulderPiece,
  oreHeapPiece,
  mineFloorAPiece,
  mineFloorBPiece,
  mineFloorCPiece,
  mineFramePiece,
  mineFrameNarrowPiece,
  minePropPiece,
  mineRailPiece,
  mineRailEndPiece,
  mineCartPiece,
  mineCartTippedPiece,
  mineBoardsPiece,
  mineToolsPiece,
  bier,
  bones,
  cindersA,
  charredHeap,
  cindersB,
  cobwebCorner,
  cobwebPiers,
  cobwebSpan,
  crateBox,
  brazierPiece,
  doorLeaf,
  fireBasket,
  floorSlabA,
  floorSlabB,
  floorSlabC,
  gate,
  kaykitBarrel,
  kaykitCandles,
  kaykitFloor,
  kaykitGate,
  kaykitPillar,
  kaykitRubble,
  kaykitTorch,
  kaykitWall,
  ledgerA,
  ledgerB,
  ledgerC,
  niche,
  oilFlaskPiece,
  phialOwlsEyes,
  phialStoneskin,
  phialSwiftness,
  pierA,
  pierArchA,
  pierArchB,
  pierB,
  pierBroken,
  pierFallen,
  pierStump,
  pyreBed,
  reliquary,
  rubbleA,
  rubbleB,
  sarcophagusA,
  sarcophagusB,
  skulls,
  stairDown,
  stairHead,
  flask,
  axePiece,
  floorEdge,
  stairFlight1,
  stairFlight2,
  stairFlight3,
  stairFlight4,
  steps,
  storeyWallA,
  storeyWallB,
  storeyWallC,
  storeyLoculus,
  storeyCorner,
  storeyLowA,
  storeyLowB,
  storeyLowCorner,
  tombOpen,
  tomb,
  wallA,
  wallB,
  wallC,
  wallLowA,
  wallLowB,
  wallLowC,
  wallRuin,
  wellGrate,
  webHalf,
  webChest,
  webBrazier,
  webWall,
] satisfies Piece[]);
/**
 * A room as the compiler reads its file. Of an empty list of exits, of treasures or of finds it knows
 * only that it is a list of nothing, which it does not compare with a list of them. All else of a
 * room it does compare.
 */
type RoomFile = Omit<Room, 'exits' | 'treasures' | 'finds' | 'webs' | 'burnables'> & {
  exits: never[];
  burnables: never[];
  treasures: never[];
  finds: never[];
  webs: never[];
};
/** One with something lying in it. */
type RoomWithFinds = Omit<RoomFile, 'finds'> & Pick<Room, 'finds'>;
/** The room of fire has both. */
type RoomOfFire = Omit<RoomFile, 'burnables' | 'finds'> & Pick<Room, 'burnables' | 'finds'>;
export const ROOMS: Table<Room> = byId([
  bay as RoomFile,
  catacombRoom as RoomFile,
  duel as RoomFile,
  practice as RoomWithFinds,
  fade as RoomFile,
  heights as RoomFile,
  torchRoom as RoomFile,
  lightKinds as RoomFile,
  doorsRoom as RoomFile,
  storey as RoomFile,
  cutRoom as RoomFile,
  watchRoom as RoomFile,
  webRoom as RoomFile,
  fireRoom as RoomOfFire,
  modelsRoom as RoomFile,
  mineRoom as RoomFile,
]);
export const SENSES_RULES = byId([sensesRules satisfies SensesRules]);
export const SKILLS = byId([
  cleave as Skill,
  shieldBash as Skill,
  overheadSmash as Skill,
  goblinStab as Skill,
  goblinLunge as Skill,
  goblinShot as Skill,
  goblinShout as Skill,
  orcHew as Skill,
  orcShieldPunch as Skill,
  orcRoar as Skill,
  bruteSlam as Skill,
  bruteSweep as Skill,
  bruteBackhand as Skill,
  whirlwind as Skill,
  holdGround as Skill,
  stab as Skill,
  backstab as Skill,
  poisonedBlade as Skill,
  throwSand as Skill,
  snuff as Skill,
  quickShot as Skill,
  aimedShot as Skill,
  cripplingBolt as Skill,
  kick as Skill,
  knife as Skill,
  bandage as Skill,
  chop as Skill,
  sunder as Skill,
  hamstring as Skill,
]);

/** The compiler cannot tell that a list read from JSON has the entry that its schema asks for. */
const asTemplate = (template: unknown): Template => template as Template;
export const TEMPLATES = byId([
  asTemplate(charnelPit),
  asTemplate(chapel),
  asTemplate(collapse),
  asTemplate(corridorX),
  asTemplate(corridorZ),
  asTemplate(cryptChamber),
  asTemplate(cryptCrossing),
  asTemplate(cryptEntrance),
  asTemplate(cryptExit),
  asTemplate(cryptHall),
  asTemplate(cryptSide),
  asTemplate(cryptStairX),
  asTemplate(cryptStairZ),
  asTemplate(galleryHall),
  asTemplate(nave),
  asTemplate(ossuary),
  asTemplate(vault),
]);

/** Every table, under the name of its folder in content/. */
export const CONTENT = {
  ammunition: AMMUNITION,
  atmospheres: ATMOSPHERES,
  burnables: BURNABLES,
  cameras: CAMERAS,
  characters: CHARACTERS,
  combat: COMBAT_RULES,
  dungeons: DUNGEONS,
  effects: EFFECTS,
  feel: FEEL,
  fights: FIGHTS,
  groups: GROUP_RULES,
  items: ITEMS,
  levels: LEVELS,
  'light-sources': LIGHT_SOURCES,
  looks: LOOKS,
  materials: MATERIALS,
  personalities: PERSONALITIES,
  pieces: PIECES,
  rooms: ROOMS,
  senses: SENSES_RULES,
  skills: SKILLS,
  templates: TEMPLATES,
};
