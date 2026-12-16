// Test-only resolve hook: Forge's bundler accepts extensionless relative imports
// (`./engine`), but Node's ESM loader does not. Retry such specifiers with `.ts`.
import { register } from 'node:module';

const hooks = `
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND' && /^\\.{1,2}\\//.test(specifier) && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
      for (const ext of ['.ts', '.tsx', '/index.ts']) {
        try { return await next(specifier + ext, context); } catch {}
      }
    }
    throw err;
  }
}
`;
register('data:text/javascript,' + encodeURIComponent(hooks), import.meta.url);
