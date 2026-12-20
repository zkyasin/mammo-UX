/** Files that the build inlines as bytes (see "loader" in angular.json). */
declare module '*.dcm' {
  const bytes: Uint8Array;
  export default bytes;
}
declare module '*.u16' {
  const bytes: Uint8Array;
  export default bytes;
}
