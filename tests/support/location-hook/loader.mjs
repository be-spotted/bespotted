const here = new URL("./", import.meta.url).href;
const fakes = {
  react: "react.mjs",
  "react-native": "react-native.mjs",
  "expo-location": "expo-location.mjs",
};

export async function resolve(specifier, context, nextResolve) {
  if (fakes[specifier]) {
    return { url: here + fakes[specifier], shortCircuit: true };
  }
  const extensionless =
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !/\.[cm]?[jt]sx?$/.test(specifier);
  if (extensionless && context.parentURL?.endsWith(".ts")) {
    return nextResolve(`${specifier}.ts`, context);
  }
  return nextResolve(specifier, context);
}
