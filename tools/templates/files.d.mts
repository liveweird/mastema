/** A file of content/templates/ as the tool gives it. */
export interface TemplateFile {
  readonly file: string;
  readonly text: string;
}
export const FOLDER: string;
export function templateFiles(): Promise<TemplateFile[]>;
