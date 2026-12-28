/**
 * Fonts end up in the bundle as bytes: see "loader" in angular.json. An import attribute is not enough,
 * because the dev server (Vite) would replace a font from a package with its URL.
 */
declare module '*.ttf' {
  const bytes: Uint8Array;
  export default bytes;
}
