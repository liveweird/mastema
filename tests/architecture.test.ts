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
