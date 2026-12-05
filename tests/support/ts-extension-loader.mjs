const sharedRoot = new URL("../../src/", import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  // The web app imports shared client code as `@shared/...` (webapp/vite.config.ts).
  if (specifier.startsWith("@shared/")) {
    const path = specifier.slice("@shared/".length);
    const withExtension = /\.[cm]?[jt]sx?$/.test(path) ? path : `${path}.ts`;
    return nextResolve(new URL(withExtension, sharedRoot).href, context);
  }
  const extensionless =
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !/\.[cm]?[jt]sx?$/.test(specifier);
  if (extensionless && context.parentURL?.endsWith(".ts")) {
    return nextResolve(`${specifier}.ts`, context);
  }
  return nextResolve(specifier, context);
}
