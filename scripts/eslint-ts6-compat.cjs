// typescript-eslint 8.x's ESLint parser still imports the classic TypeScript
// compiler API and rejects a root `typescript` >= 7 before it can use its
// optional TS 7.1 native backend. The project builds with TypeScript 7.1
// (`typescript`), while the `typescript6` alias supplies that parser-only API.
const Module = require('node:module');

const typescript6 = require('typescript6');
const originalLoad = Module._load;

Module._load = function load(request, parent, isMain) {
  if (request === 'typescript') {
    return typescript6;
  }
  return originalLoad.call(this, request, parent, isMain);
};
