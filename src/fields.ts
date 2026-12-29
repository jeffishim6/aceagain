/* Standalone replacement for the @hatch/space-sdk/fields macro.
 * In the Space, actionFields() injects input limits (maxLength etc.) from
 * the action schemas at build time. On the public site the server still
 * validates every field with the same zod schemas, so returning empty
 * attribute objects is safe; inputs just don't get client-side limits. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function actionFields<T>(): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proxy: any = new Proxy(
    {},
    {
      get: () => proxy,
      ownKeys: () => [],
      getOwnPropertyDescriptor: () => undefined,
    },
  );
  return proxy;
}
