// Lets a test render the real page components without a browser: compiles .tsx with the bundler PARITY already uses,
// stands in for @forge/bridge, and renders with the test renderer that @forge/react brings along.
// It does not load the CSS, so colours and the hover text's position are checked by eye.
import { createRequire, registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { transformSync } from 'rolldown/utils';

registerHooks({
  resolve: (name, context, next) => (name === '@forge/bridge' ? { url: import.meta.url, shortCircuit: true } : next(name, context)),
  load: (url, context, next) => (url.endsWith('.tsx')
    ? { format: 'module', shortCircuit: true, source: transformSync(url, readFileSync(new URL(url), 'utf8'), { jsx: { runtime: 'automatic' } }).code } : next(url, context)),
});
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const { act, create } = createRequire(import.meta.url)('react-test-renderer');

/** What the server would answer, by resolver name. */
export const server: Record<string, (payload: any) => unknown> = {};
export const invoke = async (name: string, payload?: unknown) => server[name]!(payload);
export const view = {}, router = {};

const text = (n: any): string => (typeof n === 'string' ? n : n.children.map(text).join(''));
/** `node` stands in for every page element that the components hold a ref to. */
export async function render(element: unknown, node: object | null = null) {
  let page: any;
  await act(async () => { page = create(element, { createNodeMock: () => node }); });
  const buttons = () => page.root.findAllByType('button'), button = (name: string) => buttons().find((b: any) => text(b) === name);
  return {
    button, text: () => text(page.root), classOf: (type: string) => String(page.root.findAllByType(type)[0].props.className), role: (r: string) => page.root.find((n: any) => n.props.role === r), select: (id: string) => page.root.find((n: any) => n.type === 'select' && n.props.id === id),
    click: (name: string) => act(async () => { await button(name).props.onClick?.(); }),
    /** The blue buttons, by name. */
    blue: () => buttons().filter((b: any) => / primary/.test(b.props.className)).map(text),
    /** Starts a click without waiting for what it calls. */
    press: (name: string) => act(async () => { void button(name).props.onClick(); }),
    act: (f: () => unknown) => act(async () => { await f(); }),
    off: (...names: string[]) => names.map((n) => button(n).props.disabled === true),
  };
}
