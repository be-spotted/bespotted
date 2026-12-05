// Shared code that reads storage imports the React Native module, which does
// not load in Node; tests get an in-memory store instead.
const STUB = new URL("./memoryAsyncStorage.mjs", import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@react-native-async-storage/async-storage") return { url: STUB, shortCircuit: true };
  return nextResolve(specifier, context);
}
