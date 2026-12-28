/** `import x from "./file?base64"`: файл строкой base64 (плагин ironkarta-base64-import в vite.config.ts). */
declare module "*?base64" {
  const data: string;
  export default data;
}
