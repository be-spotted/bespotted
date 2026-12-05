// The screen's context with a few more fields for one hook. The context has
// hundreds of fields and a copy of it per hook is most of a screen render, so
// it stays behind the new object. Only for hooks that read single fields: a
// spread of the result would miss the context.
export const withExtras = <Context extends object>(context: object, extras: Partial<Context>): Context =>
  Object.assign(Object.create(context) as Context, extras);
