// @cap2ui5/abap2js

export interface Abap2jsOptions {
  /** The file the source came from: named in messages, and the class's file name. */
  file?: string;
  /** Directories the other classes a class names are read from - `zcl_other=>ty_s_row`. */
  lib?: string[];
  /** Written into the header as `// @origin <origin>`. */
  origin?: string;
  /** "esm" (the default) imports from @cap2ui5/cds-plugin, "cjs" requires it. */
  format?: "esm" | "cjs";
  /** A library built once with library( ) - reused across classes, it reads the sources once. Takes precedence over `lib`. */
  library?: Abap2jsLibrary;
}

/** The ABAP sources other classes are read from: the directories given and the runtime's downport/. */
export interface Abap2jsLibrary {
  /** Whether @abap2ui5/node-runtime's downport/ was found - abap2js( ) refuses to translate without it. */
  frameworkFound: boolean;
  /** The downport/ directory read for the framework's types. */
  frameworkDir: string | null;
}

/** Index the ABAP sources in `lib` and the runtime's downport/, for abap2js( ) to reuse across classes. */
export function library(lib?: string[]): Abap2jsLibrary;

/**
 * Translate an abap2UI5 app class - a class implementing z2ui5_if_app - into
 * a cap2UI5 app module, line for line: `code` registers the app under the
 * class's name with defineApp( ). What the translation does not know it
 * refuses with an Abap2jsError naming file, row and column.
 */
export function abap2js(source: string, options?: Abap2jsOptions): { name: string; code: string };

/** What abap2js throws for a class it does not translate. */
export class Abap2jsError extends Error {
  file: string;
  row?: number;
  col?: number;
}
