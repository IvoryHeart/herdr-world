// Bun's `with { type: "text" }` import: the file's text, embedded in the binary.
declare module "*.sh" {
  const text: string;
  export default text;
}
declare module "*.ps1" {
  const text: string;
  export default text;
}
declare module "*/model-relay.mjs.txt" {
  const text: string;
  export default text;
}
declare module "*/sshd_config" {
  const text: string;
  export default text;
}
declare module "*/Containerfile" {
  const text: string;
  export default text;
}
declare module "*/egress-relay.mjs.txt" {
  const text: string;
  export default text;
}
