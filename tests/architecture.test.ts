// The boundary of packages/*: what they may import, depend on and compile against.
// Lint says the same, but a comment can switch lint off. Nothing switches this off.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const packagesRoot = resolve(import.meta.dirname, '../packages');
/** Packages may import it, so its source has to keep to the same boundary. */
const contractsRoot = resolve(import.meta.dirname, '../contracts');

/** The only packages that a package may depend on or import. */
const ALLOWED = ['@mastema/contracts'];
/** Dev dependencies that only the files under a package's test/ folder may import. */
const TEST_ONLY = ['fast-check', 'vitest'];
/** Every kind of file that can hold an import. */
const SOURCE = /\.[cm]?[jt]sx?$/;

const inTests = (path: string) => path === 'test' || path.startsWith('test/');

/** Every module a file names; `undefined` stands for a name that only running the code gives. */
function specifiersOf(file: ts.SourceFile): (string | undefined)[] {
  const found: (string | undefined)[] = [];
  const add = (name: ts.Node | undefined) => {
    found.push(name && ts.isStringLiteralLike(name) ? name.text : undefined);
  };

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      add(node.moduleSpecifier);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add(node.moduleSpecifier);
    } else if (ts.isExternalModuleReference(node)) {
      add(node.expression);
    } else if (ts.isImportTypeNode(node)) {
      add(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined);
    } else if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
      add(node.name);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const target = ts.isPropertyAccessExpression(callee) ? callee.expression : callee;
      if (
        callee.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(target) && target.text === 'require')
      ) {
        add(node.arguments[0]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** `/// <reference>` and `/// <amd-dependency>` lines. A package needs none. */
function directivesOf(file: ts.SourceFile): string[] {
  return [
    ...file.referencedFiles.map(({ fileName }) => `path="${fileName}"`),
    ...file.typeReferenceDirectives.map(({ fileName }) => `types="${fileName}"`),
    ...file.libReferenceDirectives.map(({ fileName }) => `lib="${fileName}"`),
    ...file.amdDependencies.map(({ path }) => `amd-dependency="${path}"`),
  ];
}

/**
 * `declare` statements. One could claim that a browser or Node global exists here, and the compiler
 * would believe it. `declare module 'name'` counts as an import instead.
 */
function declarationsOf(file: ts.SourceFile): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const named = ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name);
    const declared =
      ts.canHaveModifiers(node) &&
      ts.getModifiers(node)?.some(({ kind }) => kind === ts.SyntaxKind.DeclareKeyword);
    if (declared && !named) found.push(node.getText(file).split('\n', 1)[0] ?? '');
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Comments that switch off the type checker or the linter. */
function silencersOf(file: ts.SourceFile): string[] {
  const comments = new Map<number, string>();
  const visit = (node: ts.Node) => {
    for (const { pos, end } of [
      ...(ts.getLeadingCommentRanges(file.text, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(file.text, node.end) ?? []),
    ]) {
      comments.set(pos, file.text.slice(pos, end));
    }
    for (const child of node.getChildren(file)) {
      if (!ts.isJSDoc(child)) visit(child);
    }
  };
  visit(file);
  return [...comments.values()].filter((text) => /eslint-disable|@ts-|^\/\*\s*eslint\s/.test(text));
}

function isAllowed(specifier: string, path: string): boolean {
  if (ALLOWED.includes(specifier)) return true;
  if (TEST_ONLY.includes(specifier)) return inTests(path);
  if (!/^\.\.?(\/|$)/.test(specifier)) return false;

  // A relative path must stay in the package, and only tests may reach into test/.
  const target = posix.join(posix.dirname(path), specifier);
  const parts = target.split('/');
  if (parts[0] === '..' || parts.includes('node_modules')) return false;
  return inTests(path) || !inTests(target);
}

/** What is wrong with one file. `path` starts at the package's own folder. */
function sourceProblems(path: string, text: string): string[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  return [
    ...specifiersOf(file)
      .filter((specifier) => specifier === undefined || !isAllowed(specifier, path))
      .map((specifier) =>
        specifier === undefined
          ? `${path}: imports a name that cannot be checked`
          : `${path}: imports '${specifier}'`,
      ),
    ...directivesOf(file).map((directive) => `${path}: has a reference to ${directive}`),
    ...declarationsOf(file).map((text) => `${path}: declares a global: ${text}`),
    ...silencersOf(file).map((comment) => `${path}: has the comment ${comment}`),
  ];
}

/** What is wrong with a package.json. */
function manifestProblems(manifest: Record<string, unknown>): string[] {
  const fields = {
    dependencies: ALLOWED,
    peerDependencies: ALLOWED,
    optionalDependencies: ALLOWED,
    devDependencies: [...ALLOWED, ...TEST_ONLY],
  };
  const problems = Object.entries(fields).flatMap(([field, names]) =>
    Object.entries((manifest[field] ?? {}) as Record<string, string>).flatMap(([name, version]) => {
      if (!names.includes(name)) return [`${field}: ${name} is not allowed`];
      // An alias, a path or a URL would put something else behind an allowed name.
      return /^\d+\.\d+\.\d+$/.test(version)
        ? []
        : [`${field}: ${name} is not pinned to a version: ${version}`];
    }),
  );
  for (const field of ['bundleDependencies', 'bundledDependencies']) {
    if (field in manifest) problems.push(`${field}: not allowed`);
  }
  return problems;
}

/** What is wrong with the compiler options that a tsconfig.json in `folder` resolves to. */
function compilerProblems(config: unknown, folder: string): string[] {
  const { options, errors } = ts.parseJsonConfigFileContent(config, ts.sys, folder);
  // 18003 says that the config matches no files, which is no concern here.
  const problems = errors
    .filter((error) => error.code !== 18003)
    .map((error) => ts.flattenDiagnosticMessageText(error.messageText, ' '));
  if (!options.lib) problems.push('no "lib", so the DOM is included');
  for (const lib of options.lib ?? []) {
    if (!/^lib\.es(\d+|next)(\.[\w.]+)?\.d\.ts$/.test(lib)) problems.push(`"lib" holds ${lib}`);
  }
  if (options.types?.length !== 0) problems.push('"types" is not empty');
  return problems;
}

/** The problems of every source file under `part` of the package in `folder`. */
function folderProblems(folder: string, part = '.'): string[] {
  const files = filesOf(join(folder, part));
  if (files.length === 0) return [`${part}: has no source files`];
  return files.flatMap(({ path, isLink }) => {
    const local = relative(folder, path).split(sep).join('/');
    return isLink
      ? [`${local}: is a symbolic link`]
      : sourceProblems(local, readFileSync(path, 'utf8'));
  });
}

function readManifest(folder: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Record<string, unknown>;
}

function readCompilerConfig(folder: string): unknown {
  const path = join(folder, 'tsconfig.json');
  expect(existsSync(path)).toBe(true);
  return (ts.readConfigFile(path, (file) => ts.sys.readFile(file)) as { config: unknown }).config;
}

/** Every source file of a package and every symbolic link, which could lead out of it. */
function filesOf(folder: string): { path: string; isLink: boolean }[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules') return [];
    const full = join(folder, entry.name);
    if (entry.isDirectory()) return filesOf(full);
    const isLink = entry.isSymbolicLink();
    return isLink || SOURCE.test(entry.name) ? [{ path: full, isLink }] : [];
  });
}

/** The folder of the brains, inside packages/sim. */
const BRAIN = 'src/brain/';
/** What every file of a brain may import. None of it holds what another character does. */
const BRAIN_MAY = ['@mastema/contracts', 'src/angles', 'src/rng', 'src/time', 'src/world-query'];
/** Modules of which one file may use the types, and nothing that runs. */
const BRAIN_TYPES: Readonly<Record<string, readonly string[]>> = {
  'src/brain/dummy.ts': ['src/commands'],
  // The shape of a fire: a round place at the height of its flame.
  'src/brain/felt.ts': ['src/fires'],
  'src/brain/steer.ts': ['src/fires'],
  // It copies its own body out of these, and names the record that `recall` fills in.
  'src/brain/view.ts': [
    'src/characters',
    'src/combat/actions',
    'src/effects',
    // The shape of a fire, and of the places of those that it has seen.
    'src/fires',
    'src/senses/awareness',
    'src/senses/fires',
    // The shape of what it is handed of the dark lights.
    'src/senses/tending',
    'src/sim',
  ],
};
/** Plain functions of numbers that one file may use, which tell it of nobody. */
const BRAIN_SUMS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  // Whether a body at a place that it remembers is in the area of a blow.
  'src/brain/others.ts': { 'src/combat/areas': ['overlaps', 'Area'] },
  // Whether the line that a blow needs is clear, by the rule of the hit, in the world of walls that
  // it is given.
  'src/brain/options.ts': { 'src/combat/areas': ['middlesSee'] },
  // Which skill is a blow, and whether one reaches from one height to another.
  'src/brain/view.ts': {
    'src/combat/areas': ['isBlow', 'withinBlowHeight'],
    // What the rules say of an effect that lies on its own body.
    'src/effects/stats': ['effectOf'],
    // What the rules say of the arrow of a skill.
    'src/projectiles/ammunition': ['ammunitionOf', 'shotHarm'],
  },
  // What holds a body up, by the movement's own rule, in the world of walls that it is given.
  'src/brain/floor.ts': { 'src/footing': ['footingAt', 'OFF', 'withinStep'] },
  // Whether its own hand gets at a place.
  'src/brain/shots.ts': { 'src/combat/reach': ['inHand'] },
  'src/brain/decide.ts': { 'src/combat/reach': ['inHand'] },
  'src/brain/doors.ts': { 'src/combat/reach': ['inHand'] },
  // Whether two heights are no more than a step apart, and whether one hangs beyond its own rim.
  'src/brain/path.ts': { 'src/footing': ['footingAt', 'withinStep'] },
  // Whether a way or a place comes into a fire that it is given, by the rule of the paths, and how
  // far from its flame and how far up and down that fire reaches a body.
  'src/brain/felt.ts': {
    'src/fires': ['reachesHeight', 'reachOf', 'roundOf'],
    // Whether the foot of a thing is within a step of its own.
    'src/footing': ['withinStep'],
    'src/paths/grid': ['burnsOn', 'MARGIN', 'untilFire'],
  },
  // The movement's own move of one body, through the world of walls that it is given and among the
  // bodies that the brain knows of.
  'src/brain/throw.ts': {
    'src/footing': ['footingAt'],
    'src/stride': ['atOneHeight', 'Crowd', 'meetBody', 'Mover', 'shapeOf', 'stride'],
  },
  // The door counts the arrows in a brain's own quivers, and writes where oil has been spilt into
  // the things that it knows.
  'src/brain/index.ts': {
    'src/flasks': ['placePools'],
    'src/projectiles': ['countArrows'],
    'src/carried': ['torchOf'],
    'src/flames': ['feelFlames'],
  },
};
/** The one file that is handed the simulation, and what it may import besides. */
const BRAIN_DOOR = 'src/brain/index.ts';
const DOOR_MAY = ['src/characters', 'src/commands', 'src/senses', 'src/sim'];
/**
 * What it may ask the senses for. The rest of them tells of now. So does `seesArrow`, but of arrows
 * at rest alone, and those do not move.
 */
const SENSES_MAY = [
  'recall',
  'recalledAt',
  'seesSnuffable',
  'createAwareness',
  'copyAwareness',
  'seesArrow',
  'knowsFires',
  'knowsDark',
];
/**
 * Every use that the door makes of the simulation, as it is written there. Each stands for one place
 * in the file: a second one, even of the same form, needs a line of its own.
 */
const DOOR_READS = [
  'sim.rules',
  'sim.tick',
  // To hand a brain what it knew one reaction ago.
  'lookAtOthers(sim, id, mind, view)',
  'chooseFoe(view, mind, sim.tick)',
  'recall(sim, id, other.id, other.known)',
  'sim.tick',
  // To hand each brain its own body.
  'sim.brains.length',
  'ofCharacter(sim.characters, id)',
  'ofCharacter(sim.brains, id)',
  'sim.views[id]',
  // To have every brain learn what one holds, as he changes his weapon.
  'sim.rules',
  'sim.views',
  'ofCharacter(sim.combat, id)',
  'lookAtSelf(view, self, fighter, ofCharacter(sim.effects, id), rules, tick)',
  // How many arrows are in its own quiver, for each of its skills.
  'countArrows(sim, self, view.own.arrows)',
  // To show one with an empty quiver the arrow that it sees.
  'seesArrow(sim, id, view.arrow)',
  // To show it the light that gives an enemy away, as it knew one reaction ago.
  'seesSnuffable(sim, id, view.light)',
  // To show a bearer the light that it knows to be dark, as it knew one reaction ago.
  'knowsDark(sim, id, view.dark)',
  // How late it knew that.
  'recalledAt(sim, id, other.id)',
  // Whether its own hand holds a torch.
  'torchOf(sim, id)',
  // Where the pools of oil lie, which it knows as it knows the things that burn.
  'placePools(sim, view.kindling)',
  // Where and when it last stood in flames itself.
  'feelFlames(sim.flames, id, view.own.flames)',
  // Where the fires are that it has seen, as it knew one reaction ago.
  'knowsFires(sim, id, view.seen)',
  // To let everyone know that it took flight, or that its flight is over.
  "tell(sim, self, ran ? 'rallied' : 'fled', rules.groups.call.reach)",
  'sim.events.push({ kind, character: id, at: { x, y, z } })',
  // To describe what a brain keeps, how much it fears and whether it still goes its way.
  'sim.tick',
  '(sim as RunningSim).views[character]?.fear',
  'ofCharacter((sim as RunningSim).brains, character)',
];
/** The types of the simulation. Whatever has one of them has to be called `sim`. */
const SIM_TYPES = ['Sim', 'RunningSim'];

/** The names that an import takes, or `*`; each with whether it is only a type. */
function namesOf({
  importClause: clause,
}: ts.ImportDeclaration): { name: string; type: boolean }[] {
  if (!clause) return [{ name: '*', type: false }];
  const typed = clause.phaseModifier === ts.SyntaxKind.TypeKeyword;
  const bindings = clause.namedBindings;
  if (clause.name || !bindings || ts.isNamespaceImport(bindings))
    return [{ name: '*', type: typed }];
  return bindings.elements.map(({ isTypeOnly, name, propertyName }) => ({
    name: (propertyName ?? name).text,
    type: typed || isTypeOnly,
  }));
}

/** Whether `outer` only reaches further into `inner`, casts it or hands it to a function. */
function goesOn(outer: ts.Node, inner: ts.Node): boolean {
  if (ts.isCallExpression(outer)) return true;
  return (
    (ts.isParenthesizedExpression(outer) ||
      ts.isAsExpression(outer) ||
      ts.isPropertyAccessExpression(outer) ||
      ts.isElementAccessExpression(outer)) &&
    outer.expression === inner
  );
}

/**
 * Every use of the simulation in a file: each `sim`, with all that is done to it at once. One that is
 * put under another name is a plain `sim` here, and so is on no list.
 */
function simReads(file: ts.SourceFile): string[] {
  const found: string[] = [];
  const isName = (node: ts.Node) => ts.isParameter(node.parent) && node.parent.name === node;
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && node.text === 'sim' && !isName(node)) {
      let use: ts.Node = node;
      while (goesOn(use.parent, use)) use = use.parent;
      found.push(use.getText(file).replace(/\s+/g, ' '));
    } else if (ts.isTypeReferenceNode(node) && SIM_TYPES.includes(node.typeName.getText(file))) {
      const { parent } = node;
      const named = ts.isParameter(parent) ? parent.name : undefined;
      const cast = ts.isAsExpression(parent) ? parent.expression : undefined;
      if ((named ?? cast)?.getText(file) !== 'sim') found.push(parent.getText(file));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** The uses beyond those listed, each line of the list standing for one. */
function beyond(reads: readonly string[], listed: readonly string[]): string[] {
  const left = [...listed];
  return reads.filter((read) => {
    const place = left.indexOf(read);
    if (place >= 0) left.splice(place, 1);
    return place < 0;
  });
}

/**
 * What lets a brain know more than its senses told it one reaction ago. `path` starts at the folder
 * of packages/sim, and files outside the brain's folder have no such problem.
 */
function brainProblems(path: string, text: string): string[] {
  if (!path.startsWith(BRAIN)) return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const isDoor = path === BRAIN_DOOR;
  const problems: string[] = [];
  const modules = file.statements.filter(
    (node) => ts.isImportDeclaration(node) || ts.isExportDeclaration(node),
  );
  for (const node of modules) {
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
    const { text: specifier } = node.moduleSpecifier;
    const target = specifier.startsWith('.')
      ? posix.join(posix.dirname(path), specifier).replace(/\/index$/, '')
      : specifier;
    // The door is not for the files behind it: they would reach the simulation through it.
    if (target === 'src/brain') problems.push(`${path}: imports its own door`);
    if (target.startsWith(BRAIN) || target === 'src/brain' || BRAIN_MAY.includes(target)) continue;
    const names = ts.isImportDeclaration(node)
      ? namesOf(node)
      : [{ name: '*', type: node.isTypeOnly }];
    for (const { name, type } of names) {
      const allowed =
        (type && BRAIN_TYPES[path]?.includes(target)) ||
        BRAIN_SUMS[path]?.[target]?.includes(name) ||
        (isDoor &&
          DOOR_MAY.includes(target) &&
          (type || target !== 'src/senses' || SENSES_MAY.includes(name)));
      if (!allowed) problems.push(`${path}: takes ${name} from '${specifier}'`);
    }
  }
  for (const read of beyond(simReads(file), isDoor ? DOOR_READS : [])) {
    problems.push(`${path}: reads ${read}`);
  }
  return problems;
}

const packages = readdirSync(packagesRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe('the boundary of the packages', () => {
  it('has packages to check', () => {
    expect(packages).toContain('sim');
  });

  describe.each(packages)('packages/%s', (name) => {
    const folder = join(packagesRoot, name);

    it('imports only what it may, and silences no check', () => {
      expect(folderProblems(folder)).toEqual([]);
    });

    it('depends only on what it may', () => {
      expect(manifestProblems(readManifest(folder))).toEqual([]);
    });

    it('compiles without the DOM or ambient types', () => {
      expect(compilerProblems(readCompilerConfig(folder), folder)).toEqual([]);
    });
  });

  it('holds for the source of the contracts, which packages import', () => {
    // Its scripts and tests are tools and do use Node.
    expect(folderProblems(contractsRoot, 'src')).toEqual([]);
    expect(manifestProblems(readManifest(contractsRoot))).toEqual([]);
    expect(compilerProblems(readCompilerConfig(contractsRoot), contractsRoot)).toEqual([]);
  });
});

describe('the boundary of the brains', () => {
  const folder = join(packagesRoot, 'sim');
  const files = filesOf(join(folder, BRAIN)).map(({ path }) => ({
    path: relative(folder, path).split(sep).join('/'),
    text: readFileSync(path, 'utf8'),
  }));

  it('lets a brain learn of others through `recall` alone', () => {
    expect(files.map(({ path }) => path)).toContain(BRAIN_DOOR);
    expect(files.flatMap(({ path, text }) => brainProblems(path, text))).toEqual([]);
  });

  it('finds every way in which the door reads the simulation', () => {
    const door = files.find(({ path }) => path === BRAIN_DOOR);
    const file = ts.createSourceFile(BRAIN_DOOR, door?.text ?? '', ts.ScriptTarget.Latest, true);

    // A use that is no longer there would leave the list too wide.
    expect(simReads(file).sort()).toEqual([...DOOR_READS].sort());
  });

  // The rule proves on samples that it can fail.
  it.each([
    ['the senses of now', "import { hasNoticed } from '../senses';"],
    ['combat', "import { actionOf } from '../combat';"],
    ['the lights', "import { lightLevelAt } from '../light';"],
    ['the simulation', "import { step } from '../sim';"],
    ['the type of the simulation', "import type { Sim } from '../sim';"],
    ['everything of the senses', "import * as senses from '../senses';"],
    ['a re-export', "export { recall } from '../senses';"],
    ['its own door', "import { stepBrains } from './index';"],
    ['its own door by its folder', "import { stepBrains } from '.';"],
    ['the state of the characters', 'const others = (sim) => sim.characters.length;'],
  ])('catches %s in a file behind the door', (_what, text) => {
    expect(brainProblems('src/brain/decide.ts', text)).toHaveLength(1);
  });

  it.each([
    ['the senses of now', "import { hasNoticed } from '../senses';"],
    ['combat', "import { actionOf } from '../combat';"],
    ['another by its place', 'const foe = sim.characters[1];'],
    ['another through a helper', 'const foe = ofCharacter(sim.characters, foeId);'],
    ['the fight of another', 'const foe = ofCharacter(sim.combat, foeId);'],
    ['what a cast hides', 'const foe = (sim as RunningSim).characters.at(0);'],
    ['what is taken apart', 'const { characters } = sim;'],
    ['what is renamed', 'const { characters: others } = sim as RunningSim;'],
    ['a name in quotes', "const all = sim['characters'];"],
    ['the events', 'for (const event of sim.events) notice(event);'],
    ['the senses of all', 'const all = sim.senses;'],
    ['the simulation handed on', 'decide(sim, view);'],
    ['another name for it', 'const all = sim; const at = all.characters[1]?.position;'],
    ['another name given later', 'let all; all = sim; look(all.characters);'],
    ['a record that holds it', 'const held = { sim }; look(held);'],
    ['another name as a parameter', 'const look = (all: RunningSim) => all.characters.length;'],
    [
      'a loop over all',
      'for (const other of sim.characters) if (other.id !== id) look(other.position);',
    ],
    [
      'a listed use made twice',
      'for (const id of [1, 2]) ofCharacter(sim.combat, id); ofCharacter(sim.combat, id);',
    ],
  ])('catches %s in the door itself', (_what, text) => {
    expect(brainProblems(BRAIN_DOOR, text)).toHaveLength(1);
  });

  it('lets one file use a sum of combat and nothing else of it', () => {
    const sum = "import { overlaps, type Area } from '../combat/areas';";
    const more = "import { areaOf } from '../combat/areas';";

    expect(brainProblems('src/brain/others.ts', sum)).toEqual([]);
    expect(brainProblems('src/brain/others.ts', more)).toHaveLength(1);
    expect(brainProblems('src/brain/decide.ts', sum)).toHaveLength(2);
  });

  it('catches a function where only a type may come from', () => {
    const text = "import { createCharacter, type SimCharacter } from '../characters';";

    expect(brainProblems('src/brain/view.ts', text)).toEqual([
      "src/brain/view.ts: takes createCharacter from '../characters'",
    ]);
  });

  it('lets through what a brain may use', () => {
    const text = [
      "import type { Skill } from '@mastema/contracts';",
      "import { cosDegrees } from '../angles';",
      "import type { Rng } from '../rng';",
      "import type { IWorldQuery } from '../world-query';",
      "import type { View } from './view';",
    ].join('\n');

    expect(brainProblems('src/brain/decide.ts', text)).toEqual([]);
    expect(brainProblems('src/senses/index.ts', "import { step } from '../sim';")).toEqual([]);
  });
});

/** The one place besides its own that may make a world with doors. */
const DOOR_MAKER = 'packages/sim/src/sim.ts';

/** Every use of `withDoors` that is not its definition or a call in `createSim`. */
function doorMakerProblems(path: string, text: string): string[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  if (path === 'packages/sim/src/doors.ts') return [];
  const problems: string[] = [];
  const visit = (node: ts.Node, inMaker: boolean) => {
    const within =
      inMaker ||
      (path === DOOR_MAKER && ts.isFunctionDeclaration(node) && node.name?.text === 'createSim');
    if (ts.isIdentifier(node) && node.text === 'withDoors' && !within) {
      const imported = path === DOOR_MAKER && ts.isImportSpecifier(node.parent);
      if (!imported) problems.push(`${path}: ${node.parent.getText(file)}`);
    }
    ts.forEachChild(node, (child) => {
      visit(child, within);
    });
  };
  visit(file, false);
  return problems;
}

/** The one file that may let a character take a door to be otherwise. */
const BELIEVER = 'packages/sim/src/senses/doors.ts';

/**
 * Every use of `believeDoor` outside its definition and its one caller, and every write to what
 * one takes a door to be outside `doors.ts`.
 */
function beliefProblems(path: string, text: string): string[] {
  if (path === 'packages/sim/src/doors.ts') return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const problems: string[] = [];
  const visit = (node: ts.Node) => {
    const names = ts.isIdentifier(node) && node.text === 'believeDoor' && path !== BELIEVER;
    const writes =
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      /(\.known|\.believed|\btakes)\[[^\]]*\](\[[^\]]*\])?$/.test(node.left.getText(file));
    if (names || writes)
      problems.push(`${path}: ${node.parent.getText(file).split('\n', 1)[0] ?? ''}`);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return problems;
}

/** The questions of a world. */
const QUESTIONS = ['lineOfSight', 'sweep', 'ray', 'ground'];
/** The functions that are handed a world to ask it. */
const ASKERS = ['soundDistance', 'placeSound', 'footingAt'];
/** It passes on the world that `placeSound` was handed. */
const PASSES_ON = 'apps/game/src/feel/heard.ts';

/**
 * Every question that a file of the game puts to a world which is not one of the simulation's: the world
 * that the game made knows nothing of the doors. The world of the light takes a door that burns for a
 * gap, so it is asked for a line of sight and nothing else.
 */
function askedProblems(path: string, text: string): string[] {
  // There the world is made.
  if (path.startsWith('apps/game/src/world/')) return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const ofSim = (node: ts.Node | undefined) => /(^|\.)sim\.world$/.test(node?.getText(file) ?? '');
  const ofLight = (node: ts.Node) => /(^|\.)sim\.lightWorld$/.test(node.getText(file));
  const problems: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const asks =
        ts.isPropertyAccessExpression(callee) &&
        QUESTIONS.includes(callee.name.text) &&
        !ofSim(callee.expression) &&
        !(callee.name.text === 'lineOfSight' && ofLight(callee.expression));
      const hands =
        ts.isIdentifier(callee) &&
        ASKERS.includes(callee.text) &&
        path !== PASSES_ON &&
        !ofSim(node.arguments[0]);
      if (asks || hands) problems.push(`${path}: ${node.getText(file)}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return problems;
}

/** The source files under a folder of the repository, each by its path from the root. */
function sourcesOf(folder: string): { path: string; text: string }[] {
  const root = resolve(import.meta.dirname, '..');
  return filesOf(join(root, folder)).map(({ path }) => ({
    path: relative(root, path).split(sep).join('/'),
    text: readFileSync(path, 'utf8'),
  }));
}

describe('the doors', () => {
  const game = sourcesOf('apps/game/src');
  const all = [...game, ...packages.flatMap((name) => sourcesOf(`packages/${name}/src`))];

  it('lets only createSim make a world with doors', () => {
    expect(all.map(({ path }) => path)).toContain(DOOR_MAKER);
    expect(all.flatMap(({ path, text }) => doorMakerProblems(path, text))).toEqual([]);
  });

  it('lets only senses/doors.ts ask for a belief to change', () => {
    expect(all.map(({ path }) => path)).toContain(BELIEVER);
    expect(all.flatMap(({ path, text }) => beliefProblems(path, text))).toEqual([]);
  });

  it.each([
    ['a brain that asks', 'packages/sim/src/brain/doors.ts', 'believeDoor(doors, 0, 0);'],
    ['the hand', 'packages/sim/src/combat/hand.ts', "import { believeDoor } from '../doors';"],
    ['a write past it', 'packages/sim/src/sim.ts', 'doors.known[0][1] = 0;'],
    ['a box put in', 'packages/sim/src/senses/doors.ts', 'doors.believed[0][1] = box;'],
  ])('catches %s', (_what, path, text) => {
    expect(beliefProblems(path, text)).not.toEqual([]);
  });

  it("lets the game ask no world but the simulation's", () => {
    expect(game.map(({ path }) => path)).toContain(PASSES_ON);
    expect(game.flatMap(({ path, text }) => askedProblems(path, text))).toEqual([]);
  });

  // The rules prove on samples that they can fail.
  it.each([
    ['another file of the simulation', 'packages/sim/src/replay.ts', 'withDoors(a, b, c);'],
    ['the game', 'apps/game/src/duel.ts', "import { withDoors } from '../../sim/src/doors';"],
    ['the index', 'packages/sim/src/index.ts', "export { withDoors } from './doors';"],
    ['the simulation outside createSim', DOOR_MAKER, 'export function step() { withDoors(a); }'],
  ])('catches a world with doors made in %s', (_what, path, text) => {
    expect(doorMakerProblems(path, text)).not.toEqual([]);
  });

  it.each([
    ['a line of the world that was made', 'world.lineOfSight(a, b);'],
    ['a sweep of it', 'this.world.sweep(body, a, b, hit);'],
    ['a ray', 'createWorld(boxes).ray(a, b);'],
    ['the ground', 'options.world.ground(0, a);'],
    ['a sound by it', 'soundDistance(world, a, b);'],
    // That of the light takes a door that burns for a gap, and carries no sound.
    ['a sound by the world of the light', 'soundDistance(sim.lightWorld, a, b);'],
    ['a foot on the world of the light', 'footingAt(duel.sim.lightWorld, a);'],
    ['a sweep of the world of the light', 'sim.lightWorld.sweep(a, b);'],
  ])('catches %s', (_what, text) => {
    expect(askedProblems('apps/game/src/boot.ts', text)).toHaveLength(1);
  });

  it('lets the game ask the world of the simulation', () => {
    const text =
      'sim.world.ray(a, b); duel.sim.world.lineOfSight(a, b); soundDistance(sim.world, a, b);' +
      'sim.lightWorld.lineOfSight(a, b); duel.sim.lightWorld.lineOfSight(a, b);';

    expect(askedProblems('apps/game/src/boot.ts', text)).toEqual([]);
  });
});

// The checks prove on samples that they can fail.
describe.each(['ts', 'tsx', 'mts', 'cts'])('the scanner, on a .%s file', (extension) => {
  const inSource = `src/sample.${extension}`;
  const inTest = `test/sample.${extension}`;

  it('is one of the files that are read', () => {
    expect(SOURCE.test(inSource)).toBe(true);
  });

  it.each([
    ['an import', "import pc from 'playcanvas';"],
    ['a named import', "import { Application } from 'playcanvas';"],
    ['a side-effect import', "import 'playcanvas';"],
    ['a type-only import', "import type { Application } from 'playcanvas';"],
    ['a re-export of everything', "export * from 'playcanvas';"],
    ['a named re-export', "export { Application } from 'playcanvas';"],
    ['a type re-export', "export type { Application } from 'playcanvas';"],
    ['an import assignment', "import pc = require('playcanvas');"],
    ['a require call', "const pc = require('playcanvas');"],
    ['require.resolve', "require.resolve('playcanvas');"],
    ['a dynamic import', "export const load = () => import('playcanvas');"],
    ['a dynamic import of a template', 'export const load = () => import(`playcanvas`);'],
    ['an import type', "let app: import('playcanvas').Application;"],
    ['typeof import', "type Engine = typeof import('playcanvas');"],
    ['a module declaration', "declare module 'playcanvas' {}"],
    ['the physics engine', "import 'jolt-physics';"],
    ['a Node module', "import { readFile } from 'node:fs/promises';"],
    ['an app by name', "import '@mastema/game';"],
    ['a path inside contracts', "import '@mastema/contracts/src/index';"],
    ['an app by relative path', "import '../../../apps/game/src/main';"],
    ['node_modules by relative path', "import '../node_modules/playcanvas';"],
    ['an absolute path', "import '/workspace/apps/game/src/main';"],
  ])('catches %s', (_form, text) => {
    expect(sourceProblems(inSource, text)).toHaveLength(1);
    // Tests are inside the boundary too.
    expect(sourceProblems(inTest, text)).toHaveLength(1);
  });

  it.each([
    ['a dynamic import', 'export const load = (name: string) => import(name);'],
    ['a require call', 'const loaded = require(process.argv[2]);'],
  ])('refuses %s whose name it cannot read', (_form, text) => {
    expect(sourceProblems(inSource, text)).toEqual([
      `${inSource}: imports a name that cannot be checked`,
    ]);
  });

  it.each([
    '/// <reference lib="dom" />',
    '/// <reference types="node" />',
    '/// <reference path="../../../apps/game/src/env.d.ts" />',
    '/// <amd-dependency path="playcanvas" />',
  ])('catches %s', (text) => {
    expect(sourceProblems(inSource, text)).toHaveLength(1);
  });

  it.each([
    'declare const localStorage: { getItem(key: string): string | null };',
    'declare let process: { env: Record<string, string> };',
    'declare function setTimeout(run: () => void, ms: number): number;',
    'declare global {\n  const document: { title: string };\n}',
    'export declare const performance: { now(): number };',
  ])('catches the declared global in %j', (text) => {
    expect(sourceProblems(inSource, text)).toHaveLength(1);
  });

  it.each([
    '// eslint-disable-next-line\nMath.random();',
    '/* eslint-disable */',
    '/* eslint no-restricted-imports: off */',
    'export const a = 1; // @ts-ignore',
    '// @ts-nocheck\nexport const a = 1;',
    'export function f() {\n  // @ts-expect-error\n  return 1;\n}',
    'export const a = 1;\n/** @ts-ignore */',
    'export const list = [\n  1, /* eslint-disable */\n];',
  ])('catches the comment in %j', (text) => {
    expect(sourceProblems(inSource, text)).toHaveLength(1);
  });

  it('lets through what a package may use', () => {
    const text = [
      "import type { LightSource } from '@mastema/contracts';",
      "export * from './light';",
      "export type Sim = import('../src/sim').Sim;",
      "export const load = () => import('./rng');",
      '// The eslint configuration says the same.',
      "export const text = '// @ts-ignore, eslint-disable';",
    ].join('\n');

    expect(sourceProblems(inSource, text)).toEqual([]);
  });

  it('lets only tests use the test tools', () => {
    for (const name of TEST_ONLY) {
      const text = `import * as tool from '${name}';`;
      expect(sourceProblems(inTest, text)).toEqual([]);
      expect(sourceProblems(inSource, text)).toEqual([`${inSource}: imports '${name}'`]);
    }
  });

  it('keeps test files out of the source', () => {
    const text = "import '../test/fixtures';";

    expect(sourceProblems(inSource, text)).toHaveLength(1);
    expect(sourceProblems(inTest, text)).toEqual([]);
  });
});

describe('the manifest check', () => {
  it.each(['dependencies', 'peerDependencies', 'optionalDependencies', 'devDependencies'])(
    'catches an engine in %s',
    (field) => {
      expect(manifestProblems({ [field]: { playcanvas: '2.25.0' } })).toEqual([
        `${field}: playcanvas is not allowed`,
      ]);
    },
  );

  it('catches a test tool outside devDependencies', () => {
    expect(manifestProblems({ dependencies: { vitest: '5.1.2' } })).toHaveLength(1);
  });

  it.each(['npm:playcanvas@2.25.0', 'file:../../apps/game', '*', '^0.0.0'])(
    'catches an allowed name that stands for %s',
    (version) => {
      expect(manifestProblems({ dependencies: { '@mastema/contracts': version } })).toHaveLength(1);
    },
  );

  it('catches bundled dependencies', () => {
    expect(manifestProblems({ bundleDependencies: ['playcanvas'] })).toHaveLength(1);
  });

  it('lets through what a package may use', () => {
    expect(
      manifestProblems({
        dependencies: { '@mastema/contracts': '0.0.0' },
        devDependencies: { 'fast-check': '5.0.1' },
      }),
    ).toEqual([]);
  });
});

describe('the compiler check', () => {
  const folder = join(packagesRoot, 'sim');
  const extending = (compilerOptions: object) => ({
    extends: '../../tsconfig.base.json',
    compilerOptions,
  });

  it('lets through the base options', () => {
    expect(compilerProblems(extending({}), folder)).toEqual([]);
  });

  it.each([
    ['the DOM', extending({ lib: ['ES2023', 'DOM'] })],
    ['part of the DOM', extending({ lib: ['ES2023', 'DOM.Iterable'] })],
    ['the web worker library', extending({ lib: ['ES2023', 'WebWorker'] })],
    ['ambient types', extending({ types: ['node'] })],
  ])('catches %s', (_what, config) => {
    expect(compilerProblems(config, folder)).toHaveLength(1);
  });

  it('catches options that are left to their defaults', () => {
    expect(compilerProblems({}, folder)).toEqual([
      'no "lib", so the DOM is included',
      '"types" is not empty',
    ]);
  });
});
