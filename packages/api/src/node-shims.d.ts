declare module "node:fs" {
  export function readFileSync(path: string, encoding?: string): string;
  export function existsSync(path: string): boolean;
  export function unlinkSync(path: string): void;
}
declare module "node:path" {
  export function join(...paths: string[]): string;
}
declare const __dirname: string;
declare const require: (id: string) => any;
